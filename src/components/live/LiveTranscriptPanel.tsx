import { useLayoutEffect, useRef, useState } from "react";
import { Button, Card, Space, Tag, Typography } from "antd";
import { DownOutlined } from "@ant-design/icons";
import type { ScriptureSearchMatch, TranscriptChunkDto } from "@shared/types";
import { VerseMatchRow } from "@/components/live/VerseMatchRow";
import { lineText } from "@/hooks/useLiveVerseDetection";

const { Text, Paragraph } = Typography;

interface Props {
  chunks: TranscriptChunkDto[];
  interimText?: string;
  byChunk: Record<string, ScriptureSearchMatch[]>;
  pendingLocalId: string | null;
  aiBusy: boolean;
  aiAvailable: boolean;
  noBible: boolean;
  bibleVersion: string;
  pinnedKeys: string[];
  pinningKey: string | null;
  selectedText: string;
  onSelect: (text: string) => void;
  onFind: (text: string) => void;
  onPin: (match: ScriptureSearchMatch) => void;
}

/** Within this many px of the bottom counts as "following the live transcript". */
const STICK_PX = 48;

export function LiveTranscriptPanel({
  chunks,
  interimText,
  byChunk,
  pendingLocalId,
  aiBusy,
  aiAvailable,
  noBible,
  bibleVersion,
  pinnedKeys,
  pinningKey,
  selectedText,
  onSelect,
  onFind,
  onPin,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [showJump, setShowJump] = useState(false);

  const verseCount = Object.values(byChunk).reduce((n, list) => n + list.length, 0);

  // Runs after lines or verses change but before paint, so the view never visibly jumps.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (following.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      setShowJump(true);
    }
  }, [chunks.length, verseCount, pendingLocalId]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    following.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
    if (following.current) setShowJump(false);
  };

  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    following.current = true;
    setShowJump(false);
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const handleMouseUp = () => {
    const selection = window.getSelection()?.toString().trim();
    if (selection) onSelect(selection);
  };

  return (
    <Card
      title={
        <Space size={6} wrap>
          <span>Live Transcript</span>
          {aiAvailable ? (
            <Tag color={aiBusy ? "processing" : "purple"}>{aiBusy ? "AI checking…" : "AI verse finder on"}</Tag>
          ) : null}
          {interimText ? (
            <Text type="secondary" style={{ fontSize: 12, fontWeight: "normal" }}>
              {interimText}
            </Text>
          ) : null}
        </Space>
      }
      style={{ height: "100%" }}
      styles={{ body: { padding: 0, position: "relative" } }}
      extra={
        <Button size="small" type="primary" disabled={!selectedText.trim()} onClick={() => onFind(selectedText)}>
          Find highlighted
        </Button>
      }
    >
      <div
        ref={scrollRef}
        onScroll={onScroll}
        style={{
          height: "calc(100vh - 300px)",
          minHeight: 380,
          overflowY: "auto",
          overscrollBehavior: "contain",
          padding: "12px 16px",
        }}
      >
        <Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 8 }}>
          Verses appear under the line they were heard in. Highlight a few words and press Find highlighted, or
          press Find on a line.
        </Paragraph>
        {noBible ? (
          <Paragraph type="secondary" style={{ fontSize: 12 }}>
            No Bible file found for {bibleVersion}. Pick another in Settings.
          </Paragraph>
        ) : null}
        {chunks.length === 0 ? (
          <Text type="secondary">Listen (laptop mic), start the server mic, or add a manual line.</Text>
        ) : (
          chunks.map((c) => {
            const matches = byChunk[c.id] ?? [];
            return (
              <div key={c.id} style={{ marginBottom: 12 }}>
                <div onMouseUp={handleMouseUp} style={{ userSelect: "text", cursor: "text" }}>
                  <Paragraph style={{ marginBottom: c.translation ? 2 : matches.length ? 6 : 0 }}>
                    <Text type="secondary" style={{ fontSize: 11, marginRight: 8 }}>
                      {new Date(c.timestamp).toLocaleTimeString()}
                    </Text>
                    {c.text}
                    <Button size="small" type="link" style={{ paddingInline: 6 }} onClick={() => onFind(lineText(c))}>
                      Find
                    </Button>
                  </Paragraph>
                  {c.translation ? (
                    <Paragraph type="secondary" style={{ fontSize: 12, fontStyle: "italic", marginBottom: 6 }}>
                      EN: {c.translation}
                    </Paragraph>
                  ) : null}
                </div>
                {pendingLocalId === c.id && !matches.length ? (
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Looking for verses in this line…
                  </Text>
                ) : null}
                {matches.length ? (
                  <div style={{ marginLeft: 8, paddingLeft: 8, borderLeft: "3px solid #d6e4ff" }}>
                    {matches.map((m) => {
                      const key = `${m.version}|${m.reference}`;
                      return (
                        <VerseMatchRow
                          key={key}
                          match={m}
                          pinned={pinnedKeys.includes(key)}
                          pinning={pinningKey === key}
                          onPin={onPin}
                        />
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
      {showJump ? (
        <Button
          type="primary"
          shape="round"
          size="small"
          icon={<DownOutlined />}
          onClick={jumpToLatest}
          style={{ position: "absolute", bottom: 12, left: "50%", transform: "translateX(-50%)" }}
        >
          Jump to latest
        </Button>
      ) : null}
    </Card>
  );
}
