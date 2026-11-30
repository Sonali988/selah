import { useEffect, useState } from "react";
import { App, Button, Card, Col, Form, Input, Row, Space, Table, Tag } from "antd";
import { Link } from "react-router-dom";
import { api } from "@/api/client";
import type { CreateSermonInput, SermonDto } from "@shared/types";

const statusColor: Record<string, string> = {
  DRAFT: "default",
  LIVE: "red",
  ENDED: "orange",
  ARCHIVED: "blue",
};

export function DashboardPage() {
  const { message } = App.useApp();
  const [sermons, setSermons] = useState<SermonDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [form] = Form.useForm<CreateSermonInput & { tagsStr?: string }>();

  const load = async () => {
    setLoading(true);
    try {
      setSermons(await api.listSermons());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onCreate = async (values: CreateSermonInput & { tagsStr?: string }) => {
    const tags = values.tagsStr
      ? values.tagsStr.split(",").map((t) => t.trim()).filter(Boolean)
      : [];
    await api.createSermon({
      title: values.title,
      speaker: values.speaker,
      date: values.date,
      theme: values.theme,
      tags,
    });
    message.success("Sermon session created");
    form.resetFields();
    void load();
  };

  return (
    <Row gutter={16}>
      <Col span={10}>
        <Card title="New Sermon Session">
          <Form form={form} layout="vertical" onFinish={onCreate}>
            <Form.Item name="title" label="Title" rules={[{ required: true }]}>
              <Input placeholder="Sunday Morning — Faith Over Fear" />
            </Form.Item>
            <Form.Item name="speaker" label="Speaker" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="date" label="Date" rules={[{ required: true }]}>
              <Input type="date" />
            </Form.Item>
            <Form.Item name="theme" label="Theme">
              <Input />
            </Form.Item>
            <Form.Item name="tagsStr" label="Tags (comma-separated)">
              <Input placeholder="faith, healing" />
            </Form.Item>
            <Button type="primary" htmlType="submit">
              Create Session
            </Button>
          </Form>
        </Card>
      </Col>
      <Col span={14}>
        <Card title="Recent Sessions">
          <Table
            loading={loading}
            rowKey="id"
            dataSource={sermons}
            pagination={{ pageSize: 8 }}
            columns={[
              { title: "Title", dataIndex: "title" },
              { title: "Speaker", dataIndex: "speaker" },
              {
                title: "Date",
                dataIndex: "date",
                render: (d: string) => new Date(d).toLocaleDateString(),
              },
              {
                title: "Status",
                dataIndex: "status",
                render: (s: string) => <Tag color={statusColor[s]}>{s}</Tag>,
              },
              {
                title: "Action",
                render: (_, row) => (
                  <Space>
                    <Link to={`/live?sermonId=${row.id}`}>Open Live</Link>
                    <a href={api.exportUrl(row.id, "markdown")} target="_blank" rel="noreferrer">
                      Export MD
                    </a>
                  </Space>
                ),
              },
            ]}
          />
        </Card>
      </Col>
    </Row>
  );
}