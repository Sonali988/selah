import { useEffect, useRef } from "react";
import { Button, Card, Tag, Typography } from "antd";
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
  const bottomRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Follow new lines unless the user has scrolled up to read.
  useEffect(() => {
    const body = bodyRef.current?.parentElement;
    if (!body) return;
    const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 160;
    if (nearBottom) bottomRef.current?.scrollIntoView({ block: "end" });
  }, [chunks.length]);

  const handleMouseUp = () => {
    const selection = window.getSelection()?.toString().trim();
    if (selection) onSelect(selection);
  };

  return (
    <Card
      title={
        <span>
          Live Transcript{" "}
          {aiAvailable ? (
            <Tag color={aiBusy ? "processing" : "purple"} style={{ marginLeft: 8 }}>
              {aiBusy ? "AI checking…" : "AI verse finder on"}
            </Tag>
          ) : null}
        </span>
      }
      style={{ height: "100%" }}
      styles={{ body: { maxHeight: "calc(100vh - 260px)", minHeight: 420, overflow: "auto" } }}
      extra={
        <Button size="small" type="primary" disabled={!selectedText.trim()} onClick={() => onFind(selectedText)}>
          Find highlighted
        </Button>
      }
    >
      <div ref={bodyRef}>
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
        {interimText ? (
          <Paragraph style={{ marginTop: 8, marginBottom: 0, fontStyle: "italic", color: "#1677ff" }}>
            {interimText}
          </Paragraph>
        ) : null}
        <div ref={bottomRef} />
      </div>
    </Card>
  );
}
