import { Button, Tag, Typography } from "antd";
import type { ScriptureSearchMatch } from "@shared/types";

const { Text } = Typography;

interface Props {
  match: ScriptureSearchMatch;
  pinned: boolean;
  pinning: boolean;
  onPin: (match: ScriptureSearchMatch) => void;
}

export function VerseMatchRow({ match, pinned, pinning, onPin }: Props) {
  const weak = match.confidence < 0.5 && match.matchType !== "reference";
  const source =
    match.matchType === "reference" ? { label: "said", color: "green" } : match.matchType === "ai" ? { label: "AI", color: "purple" } : null;
  return (
    <div style={{ marginBottom: 8 }}>
      <Button
        size="small"
        type={pinned ? "default" : "primary"}
        disabled={pinned}
        loading={pinning}
        style={{ marginRight: 8 }}
        aria-label={`${pinned ? "Pinned" : "Pin"} ${match.reference}`}
        onClick={() => onPin(match)}
      >
        {pinned ? "Pinned" : "Pin"}
      </Button>
      <Text strong>{match.reference}</Text>
      <Text type="secondary" style={{ marginLeft: 6, fontSize: 11 }}>
        {match.version} · {Math.round(match.confidence * 100)}%
      </Text>
      {source ? (
        <Tag color={source.color} style={{ marginLeft: 6 }}>
          {source.label}
        </Tag>
      ) : null}
      {weak ? (
        <Tag color="orange" style={{ marginLeft: 6 }}>
          closest guess
        </Tag>
      ) : null}
      <div>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {match.text}
        </Text>
      </div>
      {match.secondary ? (
        <div>
          <Text type="secondary" style={{ fontSize: 12, fontStyle: "italic" }}>
            {match.secondary.version}: {match.secondary.text}
          </Text>
        </div>
      ) : null}
    </div>
  );
}
