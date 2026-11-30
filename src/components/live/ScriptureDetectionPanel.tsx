import { Card, List, Typography } from "antd";
import type { ScriptureReferenceDto } from "@shared/types";

interface Props {
  references: ScriptureReferenceDto[];
}

export function ScriptureDetectionPanel({ references }: Props) {
  return (
    <Card title="Scripture Detection" style={{ height: "100%" }}>
      <List
        size="small"
        dataSource={references}
        locale={{ emptyText: "Detected references from speech appear here." }}
        renderItem={(ref) => (
          <List.Item>
            <div>
              <Typography.Text strong>{ref.reference}</Typography.Text>
              <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
                {ref.version} · {(ref.confidence * 100).toFixed(0)}%
              </Typography.Text>
              {ref.verseText ? (
                <Typography.Paragraph type="secondary" style={{ marginBottom: 0, fontSize: 12 }}>
                  {ref.verseText}
                </Typography.Paragraph>
              ) : null}
            </div>
          </List.Item>
        )}
      />
    </Card>
  );
}