import { Card, List, Tag, Typography } from "antd";
import type { HighlightDto } from "@shared/types";

const typeColor: Record<string, string> = {
  KEY_POINT: "blue",
  QUOTE: "gold",
  PRAYER_POINT: "green",
};

const typeLabel: Record<string, string> = {
  KEY_POINT: "Key Point",
  QUOTE: "Quote",
  PRAYER_POINT: "Prayer Point",
};

interface Props {
  highlights: HighlightDto[];
}

export function HighlightsPanel({ highlights }: Props) {
  return (
    <Card title="Highlights" style={{ height: "100%" }}>
      <List
        size="small"
        dataSource={highlights}
        locale={{ emptyText: "Mark transcript selections as key points, quotes, or prayer points." }}
        renderItem={(item) => (
          <List.Item>
            <Tag color={typeColor[item.type]}>{typeLabel[item.type]}</Tag>
            <Typography.Text>{item.content}</Typography.Text>
          </List.Item>
        )}
      />
    </Card>
  );
}