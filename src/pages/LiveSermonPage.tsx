import { useEffect, useState } from "react";
import { Alert, App, Button, Col, Input, Row, Select, Space, Tooltip, Typography, Upload } from "antd";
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

export function LiveSermonPage() {
  const { message } = App.useApp();
  const [params] = useSearchParams();
  const sermonIdParam = params.get("sermonId");
  const [sermonOptions, setSermonOptions] = useState<{ value: string; label: string }[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(sermonIdParam ?? undefined);
  const [finding, setFinding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [manualLine, setManualLine] = useState("");
  const bibleVersion = useSettingsStore((s) => s.bibleVersion);
  const micDeviceIndex = useSettingsStore((s) => s.micDeviceIndex);
  const { health, refreshHealth } = useTranscriptionStore();

  const serverMicReady = health?.ready === true;

  const {
    activeSermon,
    transcript,
    references,
    highlights,
    selectedText,
    findResults,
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
    findScripture,
    addHighlight,
    pollLive,
    transcribeRecording,
    addManualTranscript,
    clearError,
  } = useSermonStore();

  const isLive = activeSermon?.status === "LIVE";

  useEffect(() => {
    setBibleVersionForSession(bibleVersion);
  }, [bibleVersion, setBibleVersionForSession]);

  useEffect(() => {
    void refreshHealth(true);
    void api.listSermons().then((list) => {
      setSermonOptions(list.map((s) => ({ value: s.id, label: `${s.title} — ${s.speaker}` })));
    });
  }, [refreshHealth]);

  useEffect(() => {
    if (selectedId) void loadLiveData(selectedId);
  }, [selectedId, loadLiveData]);

  useEffect(() => {
    if (activeSermon?.status !== "LIVE") return;
    const t = setInterval(() => void pollLive(), 2000);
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
    message.info("Stopped listening");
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

  const onFind = async () => {
    setFinding(true);
    try {
      await findScripture(bibleVersion);
    } finally {
      setFinding(false);
    }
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
          message="Laptop in the room"
          description={
            <ol style={{ marginBottom: 0, paddingLeft: 20 }}>
              <li>
                Open the lid and sit where the <strong>built-in mic</strong> can hear the speakers (not too far back).
              </li>
              <li>
                Click <strong>Listen (laptop mic)</strong> and allow the microphone.
              </li>
              <li>
                <strong>Before service:</strong> run <code>npm run cache:whisper-model</code> at home (uses{" "}
                <strong>base.en</strong> for better words; ~150MB once).
              </li>
              <li>Transcript updates about every 25–60 seconds; longer slices capture fuller sentences.</li>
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
          <Button type="primary" danger onClick={onStopRoomListen}>
            Stop listening
          </Button>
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
          <Button onClick={() => void stopTranscription()}>Stop server mic</Button>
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
        <Col xs={24} lg={8}>
          <LiveTranscriptPanel chunks={transcript} interimText={transcribeStatusLine} onTextSelect={setSelectedText} />
        </Col>
        <Col xs={24} lg={8}>
          <HighlightsPanel highlights={highlights} />
        </Col>
        <Col xs={24} lg={8}>
          <ScriptureDetectionPanel references={references} />
        </Col>
      </Row>

      <FindScriptureBar
        selectedText={selectedText}
        results={findResults}
        onFind={onFind}
        onAddHighlight={(t) => void addHighlight(t)}
        loading={finding || loading}
      />
    </div>
  );
}