import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert, Button, Card, Form, Input, InputNumber, Select, Space, Tag, Typography, message } from "antd";
import type { ApiKeyStatus, ApiKeysStatus } from "@shared/types";
import { api } from "@/api/client";
import { useSettingsStore } from "@/stores/settingsStore";
import { useTranscriptionStore } from "@/stores/transcriptionStore";

function KeyField({
  label,
  help,
  status,
  saving,
  onSave,
}: {
  label: string;
  help: ReactNode;
  status?: ApiKeyStatus;
  saving: boolean;
  onSave: (value: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <Form.Item
      label={
        <Space>
          {label}
          {status?.set ? <Tag color="green">Saved · ends {status.last4}</Tag> : <Tag>Not set</Tag>}
        </Space>
      }
      extra={help}
    >
      <Space.Compact style={{ width: "100%" }}>
        <Input.Password
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={status?.set ? "Paste a new key to replace it" : "Paste key"}
          autoComplete="off"
        />
        <Button
          type="primary"
          disabled={!value.trim()}
          loading={saving}
          onClick={() => {
            onSave(value);
            setValue("");
          }}
        >
          Save
        </Button>
        {status?.set && (
          <Button danger disabled={saving} onClick={() => onSave("")}>
            Remove
          </Button>
        )}
      </Space.Compact>
    </Form.Item>
  );
}

function ApiKeysCard() {
  const [keys, setKeys] = useState<ApiKeysStatus | null>(null);
  const [saving, setSaving] = useState<"sarvam" | "gemini" | null>(null);

  useEffect(() => {
    void api.apiKeys().then(setKeys).catch(() => setKeys(null));
  }, []);

  const save = useCallback(async (which: "sarvam" | "gemini", value: string) => {
    setSaving(which);
    try {
      const next = await api.saveApiKeys(which === "sarvam" ? { sarvamApiKey: value } : { geminiApiKey: value });
      setKeys(next);
      message.success(value ? "Key saved" : "Key removed");
    } catch (e) {
      message.error(e instanceof Error ? e.message : "Could not save the key");
    } finally {
      setSaving(null);
    }
  }, []);

  return (
    <Card title="Speech and AI keys" style={{ marginBottom: 16 }}>
      <Form layout="vertical">
        <KeyField
          label="Sarvam (Hindi + English speech)"
          status={keys?.sarvam}
          saving={saving === "sarvam"}
          onSave={(v) => void save("sarvam", v)}
          help={
            <>
              From <a href="https://dashboard.sarvam.ai" target="_blank" rel="noreferrer">dashboard.sarvam.ai</a>.
              Without it, Listen uses English-only speech on this computer.
            </>
          }
        />
        <KeyField
          label="Gemini (AI verse finder)"
          status={keys?.gemini}
          saving={saving === "gemini"}
          onSave={(v) => void save("gemini", v)}
          help={
            <>
              From{" "}
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                aistudio.google.com/apikey
              </a>
              . Finds paraphrased and misheard verses.
            </>
          }
        />
      </Form>
      {keys && (
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          To add another Bible, put its <code>.sqlite</code> file in{" "}
          <Typography.Text code copyable>
            {keys.bibleFolder}
          </Typography.Text>{" "}
          and restart the app.
        </Typography.Paragraph>
      )}
    </Card>
  );
}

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
      <ApiKeysCard />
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