import { Button, Card, Col, Progress, Row, Space, Typography } from "antd";
import type { FindScriptureResponse } from "@shared/types";

interface Props {
  selectedText: string;
  results: FindScriptureResponse | null;
  onFind: () => void;
  onAddHighlight: (type: "KEY_POINT" | "QUOTE" | "PRAYER_POINT") => void;
  loading?: boolean;
}

function MatchBlock({
  title,
  match,
}: {
  title: string;
  match: { reference: string; text: string; confidence: number; matchType: string } | null;
}) {
  if (!match) return <Typography.Text type="secondary">No {title.toLowerCase()}.</Typography.Text>;
  return (
    <div>
      <Typography.Text strong>{title}</Typography.Text>
      <div>
        <Typography.Text code>{match.reference}</Typography.Text>
        <Typography.Text type="secondary"> ({match.matchType})</Typography.Text>
      </div>
      <Typography.Paragraph style={{ marginBottom: 4 }}>{match.text}</Typography.Paragraph>
      <Progress percent={Math.round(match.confidence * 100)} size="small" />
    </div>
  );
}

export function FindScriptureBar({ selectedText, results, onFind, onAddHighlight, loading }: Props) {
  return (
    <Card title="Find Scripture" size="small">
      <Space wrap style={{ marginBottom: 12 }}>
        <Button type="primary" onClick={onFind} disabled={!selectedText} loading={loading}>
          Find Scripture
        </Button>
        <Button onClick={() => onAddHighlight("KEY_POINT")} disabled={!selectedText}>
          Key Point
        </Button>
        <Button onClick={() => onAddHighlight("QUOTE")} disabled={!selectedText}>
          Quote
        </Button>
        <Button onClick={() => onAddHighlight("PRAYER_POINT")} disabled={!selectedText}>
          Prayer Point
        </Button>
        <Typography.Text type="secondary">
          Selected: {selectedText ? `"${selectedText.slice(0, 80)}${selectedText.length > 80 ? "…" : ""}"` : "—"}
        </Typography.Text>
      </Space>
      {results ? (
        <Row gutter={24}>
          <Col span={12}>
            <MatchBlock title="Exact Match" match={results.exactMatch} />
          </Col>
          <Col span={12}>
            <MatchBlock title="Similar Reference" match={results.similarMatch} />
          </Col>
        </Row>
      ) : null}
    </Card>
  );
}