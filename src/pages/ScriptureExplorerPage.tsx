import { useState } from "react";
import { Alert, Button, Card, Input, List, Select, Space, Typography } from "antd";
import { api } from "@/api/client";
import { useSettingsStore } from "@/stores/settingsStore";
import type { ScriptureSearchMatch, VerseResult } from "@shared/types";
import { useEffect } from "react";

export function ScriptureExplorerPage() {
  const { bibleVersion, versions, loadVersions, setBibleVersion } = useSettingsStore();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<(VerseResult | ScriptureSearchMatch)[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    void loadVersions();
  }, [loadVersions]);

  const onSearch = async () => {
    if (!query.trim()) return;
    setLoading(true);
    setSearchError(null);
    try {
      const lookup = await api.lookupScripture(query, bibleVersion);
      if (lookup.length) {
        setResults(lookup);
      } else {
        setResults(await api.searchScripture(query, bibleVersion));
      }
    } catch (e) {
      setResults([]);
      setSearchError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Scripture Explorer" style={{ margin: 8 }}>
      {searchError ? <Alert type="error" message={searchError} showIcon style={{ marginBottom: 12 }} /> : null}
      <Space.Compact style={{ width: "100%", marginBottom: 16 }}>
        <Select
          style={{ width: 120 }}
          value={bibleVersion}
          onChange={setBibleVersion}
          options={versions.map((v) => ({ value: v, label: v }))}
        />
        <Input
          placeholder="John 3:16 or search: For God so loved the world"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onPressEnter={onSearch}
        />
        <Button type="primary" onClick={onSearch} loading={loading}>
          Search
        </Button>
      </Space.Compact>
      <List
        dataSource={results}
        locale={{ emptyText: "Search by reference or phrase (FTS5 + semantic via Find Scripture on Live page)." }}
        renderItem={(item) => (
          <List.Item>
            <div>
              <Typography.Text strong>{item.reference}</Typography.Text>
              <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
                {item.version}
              </Typography.Text>
              <Typography.Paragraph style={{ marginBottom: 0 }}>{item.text}</Typography.Paragraph>
            </div>
          </List.Item>
        )}
      />
    </Card>
  );
}