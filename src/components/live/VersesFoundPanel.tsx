import { Card, Typography } from "antd";
import type { ScriptureSearchMatch } from "@shared/types";
import { VerseMatchRow } from "@/components/live/VerseMatchRow";
import type { FoundVerse } from "@/hooks/useLiveVerseDetection";

const { Text } = Typography;

interface Props {
  found: FoundVerse[];
  aiError: string | null;
  pinnedKeys: string[];
  pinningKey: string | null;
  onPin: (match: ScriptureSearchMatch) => void;
}

export function VersesFoundPanel({ found, aiError, pinnedKeys, pinningKey, onPin }: Props) {
  return (
    <Card
      title={`Verses found${found.length ? ` (${found.length})` : ""}`}
      size="small"
      styles={{ body: { maxHeight: "calc(100vh - 470px)", minHeight: 220, overflow: "auto" } }}
    >
      {aiError ? (
        <Text type="warning" style={{ display: "block", fontSize: 12, marginBottom: 8 }}>
          AI verse finder: {aiError}
        </Text>
      ) : null}
      {found.length === 0 ? (
        <Text type="secondary">Verses heard during the sermon collect here, newest first.</Text>
      ) : (
        found.map(({ match, chunkId, timestamp }) => {
          const key = `${match.version}|${match.reference}`;
          return (
            <div key={`${chunkId}-${key}`}>
              <Text type="secondary" style={{ fontSize: 11 }}>
                {new Date(timestamp).toLocaleTimeString()}
              </Text>
              <VerseMatchRow
                match={match}
                pinned={pinnedKeys.includes(key)}
                pinning={pinningKey === key}
                onPin={onPin}
              />
            </div>
          );
        })
      )}
    </Card>
  );
}
