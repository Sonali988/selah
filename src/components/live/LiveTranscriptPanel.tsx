import { Card, Typography } from "antd";
import type { TranscriptChunkDto } from "@shared/types";

const { Text, Paragraph } = Typography;

interface Props {
  chunks: TranscriptChunkDto[];
  interimText?: string;
  onTextSelect: (text: string) => void;
}

export function LiveTranscriptPanel({ chunks, interimText, onTextSelect }: Props) {
  const fullText = chunks.map((c) => c.text).join(" ");

  const handleMouseUp = () => {
    const selection = window.getSelection()?.toString().trim();
    if (selection) onTextSelect(selection);
  };

  return (
    <Card title="Live Transcript" style={{ height: "100%" }} styles={{ body: { maxHeight: 480, overflow: "auto" } }}>
      {interimText ? (
        <Paragraph style={{ marginBottom: 12, fontStyle: "italic", color: "#1677ff" }}>
          Listening… {interimText}
        </Paragraph>
      ) : null}
      {chunks.length === 0 ? (
        <Text type="secondary">Listen (laptop mic), upload audio, or add a manual line.</Text>
      ) : (
        <>
          {chunks.map((c) => (
            <Paragraph key={c.id} style={{ marginBottom: 8 }}>
              <Text type="secondary" style={{ fontSize: 11, marginRight: 8 }}>
                {new Date(c.timestamp).toLocaleTimeString()}
              </Text>
              {c.text}
            </Paragraph>
          ))}
        </>
      )}
      <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #f0f0f0" }}>
        <Text strong>Full text (select for Find Scripture)</Text>
        <Paragraph onMouseUp={handleMouseUp} style={{ userSelect: "text", cursor: "text" }}>
          {fullText || "—"}
        </Paragraph>
      </div>
    </Card>
  );
}