import { useEffect, useRef, useState } from "react";
import type { ScriptureSearchMatch } from "@shared/types";
import { Alert, App, Button, Col, Collapse, Input, Row, Select, Space, Tooltip, Typography, Upload } from "antd";
import { AudioOutlined, UploadOutlined } from "@ant-design/icons";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import { useSermonStore } from "@/stores/sermonStore";
import { useTranscriptionStore } from "@/stores/transcriptionStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { LiveTranscriptPanel } from "@/components/live/LiveTranscriptPanel";
import { HighlightsPanel } from "@/components/live/HighlightsPanel";
import { ScriptureDetectionPanel } from "@/components/live/ScriptureDetectionPanel";
import { FindScriptureBar } from "@/components/live/FindScriptureBar";
import { VersesFoundPanel } from "@/components/live/VersesFoundPanel";
import { useLiveVerseDetection } from "@/hooks/useLiveVerseDetection";

/**
 * Spoken references first, then the AI's picks (it recognises paraphrases), then word matches.
 * A verse found by both keeps the higher confidence.
 */
function rankFindResults(local: ScriptureSearchMatch[], ai: ScriptureSearchMatch[]): ScriptureSearchMatch[] {
  const tier = (m: ScriptureSearchMatch) => (m.matchType === "reference" ? 0 : m.matchType === "ai" ? 1 : 2);
  const byStart = new Map<string, ScriptureSearchMatch>();
  for (const m of [...local, ...ai]) {
    const key = m.reference.split("-")[0]!;
    const prev = byStart.get(key);
    if (!prev || tier(m) < tier(prev) || (tier(m) === tier(prev) && m.confidence > prev.confidence)) {
      byStart.set(key, prev && m.confidence < prev.confidence ? { ...m, confidence: prev.confidence } : m);
    }
  }
  return [...byStart.values()].sort((a, b) => tier(a) - tier(b) || b.confidence - a.confidence).slice(0, 5);
}

export function LiveSermonPage() {
  const { message } = App.useApp();
  const [params] = useSearchParams();
  const sermonIdParam = params.get("sermonId");
  const [sermonOptions, setSermonOptions] = useState<{ value: string; label: string }[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(sermonIdParam ?? undefined);
  const [finding, setFinding] = useState(false);
  const [findMatches, setFindMatches] = useState<ScriptureSearchMatch[]>([]);
  const [pinningKey, setPinningKey] = useState<string | null>(null);
  const [searchedText, setSearchedText] = useState("");
  const [aiFinding, setAiFinding] = useState(false);
  const searchSeq = useRef(0);
  const [uploading, setUploading] = useState(false);
  const [manualLine, setManualLine] = useState("");
  const bibleVersion = useSettingsStore((s) => s.bibleVersion);
  const hindiVersion = useSettingsStore((s) => s.hindiVersion);
  const loadVersions = useSettingsStore((s) => s.loadVersions);
  const micDeviceIndex = useSettingsStore((s) => s.micDeviceIndex);
  const { health, refreshHealth } = useTranscriptionStore();

  const serverMicReady = health?.ready === true;

  const {
    activeSermon,
    transcript,
    references,
    highlights,
    selectedText,
    transcriptionRunning,
    browserTranscribing,
    browserTranscribeStatus,
    loading,
    error,
    loadLiveData,
    startSession,
    endSession,
    startTranscription,
    stopTranscription,
    startBrowserRoomListen,
    stopBrowserRoomListen,
    browserRoomListening,
    setSelectedText,
    setBibleVersionForSession,
    addHighlight,
    refreshLivePanels,
    pollLive,
    transcribeRecording,
    addManualTranscript,
    upsertChunk,
    clearError,
  } = useSermonStore();

  const isLive = activeSermon?.status === "LIVE";

  useEffect(() => {
    setBibleVersionForSession(bibleVersion);
  }, [bibleVersion, setBibleVersionForSession]);

  useEffect(() => {
    void refreshHealth(true);
    void loadVersions();
    void api.listSermons().then((list) => {
      setSermonOptions(list.map((s) => ({ value: s.id, label: `${s.title} — ${s.speaker}` })));
    });
  }, [refreshHealth, loadVersions]);

  useEffect(() => {
    if (selectedId) void loadLiveData(selectedId);
  }, [selectedId, loadLiveData]);

  useEffect(() => {
    if (activeSermon?.status !== "LIVE") return;
    // New lines are pushed by the server; polling only catches up pins, highlights and missed lines.
    const t = setInterval(() => void pollLive(), 5000);
    return () => clearInterval(t);
  }, [activeSermon?.status, pollLive]);

  const ensureLive = async (): Promise<boolean> => {
    if (!selectedId) {
      message.warning("Select a sermon session first");
      return false;
    }
    if (activeSermon?.status === "LIVE") return true;
    await startSession(selectedId);
    message.info("Session is now LIVE");
    return true;
  };

  const onStart = async () => {
    if (!selectedId) return;
    await startSession(selectedId);
    message.success('Session LIVE — click "Listen (laptop mic)" or upload a recording');
  };

  const onStartRoomListen = async () => {
    if (!(await ensureLive())) return;
    try {
      await startBrowserRoomListen();
      message.success("Listening — allow microphone if prompted");
    } catch (e) {
      message.error(e instanceof Error ? e.message : "Could not start microphone");
    }
  };

  const onStopRoomListen = () => {
    stopBrowserRoomListen();
    message.info("Paused — click Listen (laptop mic) to resume");
  };

  const onStartMic = async () => {
    if (!(await ensureLive())) return;
    if (!serverMicReady) {
      message.warning("Server mic needs Python/WSL. Use Upload recording or manual lines.");
      return;
    }
    try {
      await startTranscription(micDeviceIndex);
      message.success("Listening on microphone");
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Could not start mic";
      message.error(msg);
      void refreshHealth(true);
    }
  };

  const onUploadRecording = async (file: File) => {
    setUploading(true);
    try {
      if (!(await ensureLive())) return false;
      const backend = await transcribeRecording(file);
      message.success(
        backend === "browser"
          ? `Transcribed "${file.name}" in the app (browser Whisper).`
          : `Transcribed "${file.name}" on server.`
      );
    } catch (e) {
      message.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
    return false;
  };

  const onEnd = async () => {
    if (!selectedId) return;
    await endSession(selectedId);
    message.info("Session ended");
  };

  const onPin = async (match: { reference: string; version: string; text: string; confidence: number }) => {
    if (!selectedId) return;
    const key = `${match.version}|${match.reference}`;
    setPinningKey(key);
    try {
      await api.pinScripture(selectedId, match);
      await refreshLivePanels();
      message.success(`Pinned ${match.reference}`);
    } catch (e) {
      message.error(e instanceof Error ? e.message : "Could not pin that verse");
    } finally {
      setPinningKey(null);
    }
  };

  const searchPhrase = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSelectedText(trimmed);
    setSearchedText(trimmed);
    setFinding(true);
    setAiFinding(true);
    setFindMatches([]);
    const search = ++searchSeq.current;
    let local: ScriptureSearchMatch[] = [];
    let ai: ScriptureSearchMatch[] = [];
    const show = () => {
      if (search === searchSeq.current) setFindMatches(rankFindResults(local, ai));
    };

    // Word matching answers instantly; the AI's pick moves to the top a second or two later.
    const localSearch = api
      .suggestScripture(trimmed, { version: bibleVersion, hindiVersion, mode: "find" })
      .then((result) => {
        local = result.suggestions.flatMap((c) => c.matches);
        show();
        if (!result.bibleAvailable) message.warning(`No Bible file found for ${bibleVersion} or ${hindiVersion}`);
      })
      .catch((e: unknown) => message.error(e instanceof Error ? e.message : "Could not search that line"))
      .finally(() => {
        if (search === searchSeq.current) setFinding(false);
      });
    const aiSearch = api
      .aiFindScripture(trimmed, { version: bibleVersion, hindiVersion })
      .then((result) => {
        ai = result.results;
        show();
      })
      .catch(() => undefined)
      .finally(() => {
        if (search === searchSeq.current) setAiFinding(false);
      });
    await Promise.all([localSearch, aiSearch]);
  };

  const micDisabledReason = !selectedId
    ? "Select a session first"
    : !isLive
      ? "Start the session first"
      : !serverMicReady
        ? "Server mic unavailable — use Upload"
        : transcriptionRunning
          ? "Already listening"
          : "";

  const transcribeStatusLine =
    browserRoomListening || browserTranscribing ? browserTranscribeStatus || "Working…" : "";

  const roomListening = browserRoomListening;
  const pinnedKeys = references.map((r) => `${r.version}|${r.reference}`);
  const verses = useLiveVerseDetection(activeSermon?.id, transcript, bibleVersion, hindiVersion, upsertChunk);

  return (
    <div style={{ padding: 8 }}>
      {error ? (
        <Alert type="error" message={error} closable onClose={clearError} style={{ marginBottom: 12 }} showIcon />
      ) : null}

      {isLive ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="Listening during the sermon"
          description={
            <ol style={{ marginBottom: 0, paddingLeft: 20 }}>
              <li>
                <strong>Start server mic</strong> for the aux / USB feed, or <strong>Listen (laptop mic)</strong> for
                the built-in mic. With a Sarvam key both understand Hindi, English and a mix.
              </li>
              <li>A line appears about every 10 seconds; verses show under the line and in Verses found.</li>
              <li>
                <strong>Pause</strong> during worship and announcements, then resume. Silent stretches are skipped
                automatically, so they are not billed.
              </li>
            </ol>
          }
        />
      ) : null}

      {health && !health.ready ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="Room mic uses browser speech (no Python)"
          description={
            <span>
              Server mic is optional. For this PC, use <strong>Listen (laptop mic)</strong> or{" "}
              <strong>Upload recording</strong>. Advanced:{" "}
              <Link to="/settings">Settings → Transcription</Link> (WSL).
            </span>
          }
        />
      ) : health?.autoWslFallback ? (
        <Alert type="success" showIcon style={{ marginBottom: 12 }} message={health.message} />
      ) : null}

      {!selectedId ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="Create a session on Dashboard, then pick it here."
        />
      ) : !isLive ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message='Click "Start Session", then "Listen (laptop mic)" or upload a recording.'
        />
      ) : null}

      <Space style={{ marginBottom: 16 }} wrap align="center">
        <Select
          style={{ width: 320 }}
          placeholder="Select sermon session"
          options={sermonOptions}
          value={selectedId}
          onChange={setSelectedId}
        />
        <Button type="primary" onClick={onStart} disabled={!selectedId || isLive}>
          Start Session
        </Button>
        <Button danger onClick={onEnd} disabled={!selectedId || !isLive}>
          End Session
        </Button>
        {roomListening ? (
          <Tooltip title="Stop listening during worship or announcements; click Listen again to resume">
            <Button type="primary" danger onClick={onStopRoomListen}>
              Pause listening
            </Button>
          </Tooltip>
        ) : (
          <Tooltip title="Built-in mic hears the room — no mixer needed">
            <Button
              type="primary"
              icon={<AudioOutlined />}
              onClick={() => void onStartRoomListen()}
              disabled={!selectedId || !isLive || browserTranscribing}
            >
              Listen (laptop mic)
            </Button>
          </Tooltip>
        )}
        {transcriptionRunning ? (
          <Tooltip title="Stop listening during worship or announcements; click Start server mic again to resume">
            <Button danger onClick={() => void stopTranscription()}>
              Pause server mic
            </Button>
          </Tooltip>
        ) : serverMicReady && !roomListening ? (
          <Tooltip title={micDisabledReason || "Server Faster-Whisper"}>
            <Button onClick={() => void onStartMic()} disabled={!selectedId || !isLive}>
              Start server mic
            </Button>
          </Tooltip>
        ) : null}
        <Upload
          accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.webm"
          showUploadList={false}
          disabled={!selectedId || uploading || browserTranscribing || roomListening}
          beforeUpload={(file) => {
            void onUploadRecording(file);
            return false;
          }}
        >
          <Button icon={<UploadOutlined />} loading={uploading || browserTranscribing} disabled={!selectedId}>
            Upload recording
          </Button>
        </Upload>
        {activeSermon ? (
          <Typography.Text type="secondary">
            Status: <strong>{activeSermon.status}</strong>
            {roomListening
              ? ` · ${transcribeStatusLine || "room mic…"}`
              : transcriptionRunning
                ? " · server mic — a line about every 10 seconds"
                : browserTranscribing || transcribeStatusLine
                  ? ` · ${transcribeStatusLine || "Working…"}`
                  : null}
          </Typography.Text>
        ) : null}
      </Space>

      {selectedId ? (
        <Space.Compact style={{ width: "100%", marginBottom: 12 }}>
          <Input
            placeholder="Manual transcript line"
            value={manualLine}
            onChange={(e) => setManualLine(e.target.value)}
            onPressEnter={() => {
              void addManualTranscript(manualLine).then(() => {
                setManualLine("");
                message.success("Line added");
              });
            }}
          />
          <Button
            onClick={() => {
              void addManualTranscript(manualLine).then(() => {
                setManualLine("");
                message.success("Line added");
              });
            }}
            disabled={!manualLine.trim()}
          >
            Add manual line
          </Button>
        </Space.Compact>
      ) : null}

      <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
        <Col xs={24} lg={15}>
          <LiveTranscriptPanel
            chunks={transcript}
            interimText={transcribeStatusLine}
            byChunk={verses.byChunk}
            pendingLocalId={verses.pendingLocalId}
            aiBusy={verses.aiBusy}
            aiAvailable={verses.aiAvailable}
            noBible={verses.noBible}
            bibleVersion={bibleVersion}
            pinnedKeys={pinnedKeys}
            pinningKey={pinningKey}
            selectedText={selectedText}
            onSelect={setSelectedText}
            onFind={(text) => void searchPhrase(text)}
            onPin={onPin}
          />
        </Col>
        <Col xs={24} lg={9}>
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <FindScriptureBar
              selectedText={selectedText}
              searchedText={searchedText}
              matches={findMatches}
              pinnedKeys={pinnedKeys}
              pinningKey={pinningKey}
              loading={finding}
              aiLoading={aiFinding}
              onSelect={setSelectedText}
              onFind={(text) => void searchPhrase(text)}
              onPin={onPin}
              onAddHighlight={(t) => void addHighlight(t)}
            />
            <VersesFoundPanel
              found={verses.found}
              aiError={verses.aiError}
              pinnedKeys={pinnedKeys}
              pinningKey={pinningKey}
              onPin={onPin}
            />
          </Space>
        </Col>
      </Row>

      <Collapse
        size="small"
        items={[
          {
            key: "pinned",
            label: `Pinned scripture (${references.length})`,
            children: <ScriptureDetectionPanel references={references} />,
          },
          {
            key: "highlights",
            label: `Highlights (${highlights.length})`,
            children: <HighlightsPanel highlights={highlights} />,
          },
        ]}
      />
    </div>
  );
}