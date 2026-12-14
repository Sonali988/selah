import { useEffect } from "react";
import { Alert, Button, Card, Form, InputNumber, Select, Typography } from "antd";
import { useSettingsStore } from "@/stores/settingsStore";
import { useTranscriptionStore } from "@/stores/transcriptionStore";

export function SettingsPage() {
  const {
    bibleVersion,
    hindiVersion,
    micDeviceIndex,
    versions,
    loadVersions,
    setBibleVersion,
    setHindiVersion,
    setMicDeviceIndex,
  } = useSettingsStore();
  const versionOptions = versions.map((v) => ({ value: v, label: v }));
  const { health, loading, refreshHealth } = useTranscriptionStore();

  useEffect(() => {
    void loadVersions();
    void refreshHealth(true);
  }, [loadVersions, refreshHealth]);

  return (
    <div style={{ margin: 8, maxWidth: 720 }}>
      <Card title="Settings" style={{ marginBottom: 16 }}>
        <Form layout="vertical">
          <Form.Item label="English Bible (searched first)">
            <Select
              value={bibleVersion}
              onChange={setBibleVersion}
              options={versionOptions.length ? versionOptions : [{ value: "NKJV", label: "NKJV" }]}
            />
          </Form.Item>
          <Form.Item label="Hindi Bible (for Hindi speech, shown beside English)">
            <Select
              value={hindiVersion}
              onChange={setHindiVersion}
              options={versionOptions.length ? versionOptions : [{ value: "BSIOV", label: "BSIOV" }]}
            />
          </Form.Item>
          <Form.Item label="Microphone device index (server Faster-Whisper only)">
            <InputNumber value={micDeviceIndex} onChange={(v) => setMicDeviceIndex(v ?? -1)} min={-1} max={32} />
            <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
              <code>-1</code> = default device. Server mic writes a line about every 10 seconds so
              sentences stay intact (set <code>WHISPER_WINDOW_SECONDS</code> in <code>.env</code>). Not used for
              browser upload.
            </Typography.Paragraph>
          </Form.Item>
        </Form>
      </Card>

      <Card
        title="Transcription"
        extra={
          <Button onClick={() => void refreshHealth(true)} loading={loading}>
            Re-check
          </Button>
        }
      >
        {health?.ready ? (
          <Alert
            type="success"
            showIcon
            style={{ marginBottom: 16 }}
            message={`Server Whisper ready — mode: ${health.activeMode}`}
            description={health.autoWslFallback ? health.message : undefined}
          />
        ) : (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message={health?.message ?? "Checking…"}
            description={
              health?.blockedByPolicy ? (
                <div>
                  <p>
                    Windows blocked Python DLLs. The app still works: <strong>Live → Upload recording</strong> uses
                    browser Whisper; <strong>Add manual line</strong> needs no AI.
                  </p>
                  <Typography.Title level={5}>Optional — server mic</Typography.Title>
                  <ol>
                    <li>
                      WSL: <code>wsl --install</code>, then in Ubuntu{" "}
                      <code>pip install -r python/requirements.txt</code>
                    </li>
                    <li>
                      <code>.env</code>: <code>TRANSCRIPTION_MODE=wsl</code>, restart <code>npm run dev</code>
                    </li>
                    <li>Or disable Smart App Control (IT policy permitting)</li>
                  </ol>
                </div>
              ) : (
                <div>
                  <p>
                    <strong>Not required for laptop mic.</strong> Python is only for optional server mic. For room
                    capture use Live → Listen (laptop mic).
                  </p>
                  <p>
                    One-time on home Wi‑Fi: <code>npm run cache:whisper-model</code> (base.en, ~150MB) then restart.
                  </p>
                  <p>Full Python setup (optional): pip install -r python/requirements.txt</p>
                </div>
              )
            }
          />
        )}
        <Typography.Paragraph type="secondary">
          Configured: <code>TRANSCRIPTION_MODE={health?.configuredMode ?? "local"}</code>
        </Typography.Paragraph>
      </Card>
    </div>
  );
}