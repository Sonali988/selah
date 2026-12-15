import { Button, Card, Input, Space, Typography } from "antd";
import { LoadingOutlined } from "@ant-design/icons";
import type { ScriptureSearchMatch } from "@shared/types";
import { VerseMatchRow } from "@/components/live/VerseMatchRow";

const { Text } = Typography;

interface Props {
  selectedText: string;
  /** Text of the last search, so results stay labelled after the selection changes. */
  searchedText: string;
  matches: ScriptureSearchMatch[];
  pinnedKeys: string[];
  pinningKey: string | null;
  loading?: boolean;
  /** The AI search is still running (word matches may already be shown). */
  aiLoading?: boolean;
  onSelect: (text: string) => void;
  onFind: (text: string) => void;
  onPin: (match: ScriptureSearchMatch) => void;
  onAddHighlight: (type: "KEY_POINT" | "QUOTE" | "PRAYER_POINT") => void;
}

export function FindScriptureBar({
  selectedText,
  searchedText,
  matches,
  pinnedKeys,
  pinningKey,
  loading,
  aiLoading,
  onSelect,
  onFind,
  onPin,
  onAddHighlight,
}: Props) {
  return (
    <Card title="Find Scripture" size="small">
      <Space.Compact style={{ width: "100%", marginBottom: 8 }}>
        <Input
          placeholder="Highlight words in a line, or type words / a reference (English or हिंदी)"
          value={selectedText}
          onChange={(e) => onSelect(e.target.value)}
          onPressEnter={() => onFind(selectedText)}
        />
        <Button type="primary" onClick={() => onFind(selectedText)} disabled={!selectedText.trim()} loading={loading}>
          Find Scripture
        </Button>
      </Space.Compact>
      <Space wrap style={{ marginBottom: 8 }}>
        <Button size="small" onClick={() => onAddHighlight("KEY_POINT")} disabled={!selectedText.trim()}>
          Key Point
        </Button>
        <Button size="small" onClick={() => onAddHighlight("QUOTE")} disabled={!selectedText.trim()}>
          Quote
        </Button>
        <Button size="small" onClick={() => onAddHighlight("PRAYER_POINT")} disabled={!selectedText.trim()}>
          Prayer Point
        </Button>
      </Space>

      {searchedText ? (
        <div style={{ marginBottom: 8 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Results for “{searchedText.length > 90 ? `${searchedText.slice(0, 90)}…` : searchedText}”
          </Text>
          {aiLoading ? (
            <Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>
              <LoadingOutlined /> AI checking…
            </Text>
          ) : null}
        </div>
      ) : null}
      {searchedText && !loading && !aiLoading && matches.length === 0 ? (
        <Text type="secondary">
          No verse matched these words closely. Try a few words the verse itself uses (English or हिंदी), or the
          reference.
        </Text>
      ) : null}
      {matches.map((m, i) => {
        const key = `${m.version}|${m.reference}`;
        return (
          <div
            key={key}
            style={
              i === 0
                ? { background: "#f6ffed", border: "1px solid #b7eb8f", borderRadius: 6, padding: "6px 8px", marginBottom: 8 }
                : undefined
            }
          >
            {i === 0 ? (
              <Text strong style={{ fontSize: 11, color: "#389e0d", display: "block" }}>
                BEST MATCH
              </Text>
            ) : null}
            <VerseMatchRow
              match={m}
              pinned={pinnedKeys.includes(key)}
              pinning={pinningKey === key}
              onPin={onPin}
            />
          </div>
        );
      })}
    </Card>
  );
}
