import { useEffect } from "react";
import { Button, Card, Col, Form, Input, Row, Table, Space } from "antd";
import { Link } from "react-router-dom";
import { useArchiveStore } from "@/stores/archiveStore";
import { api } from "@/api/client";

export function ArchivePage() {
  const { results, loading, filters, setFilters, search } = useArchiveStore();
  const [form] = Form.useForm();

  useEffect(() => {
    void search();
  }, [search]);

  return (
    <Card title="Sermon Archive" style={{ margin: 8 }}>
      <Form
        form={form}
        layout="vertical"
        initialValues={filters}
        onFinish={(values) => {
          setFilters(values);
          void search(values);
        }}
      >
        <Row gutter={12}>
          <Col span={6}>
            <Form.Item name="speaker" label="Speaker">
              <Input />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="keyword" label="Keyword">
              <Input />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="scripture" label="Scripture">
              <Input placeholder="John 3" />
            </Form.Item>
          </Col>
          <Col span={3}>
            <Form.Item name="dateFrom" label="From">
              <Input type="date" />
            </Form.Item>
          </Col>
          <Col span={3}>
            <Form.Item name="dateTo" label="To">
              <Input type="date" />
            </Form.Item>
          </Col>
        </Row>
        <Button type="primary" htmlType="submit">
          Filter
        </Button>
      </Form>

      <Table
        style={{ marginTop: 16 }}
        loading={loading}
        rowKey="id"
        dataSource={results}
        columns={[
          { title: "Title", dataIndex: "title" },
          { title: "Speaker", dataIndex: "speaker" },
          { title: "Theme", dataIndex: "theme" },
          {
            title: "Date",
            dataIndex: "date",
            render: (d: string) => new Date(d).toLocaleDateString(),
          },
          {
            title: "Export",
            render: (_, row) => (
              <Space>
                <a href={api.exportUrl(row.id, "pdf")} target="_blank" rel="noreferrer">
                  PDF
                </a>
                <a href={api.exportUrl(row.id, "docx")} target="_blank" rel="noreferrer">
                  DOCX
                </a>
                <a href={api.exportUrl(row.id, "markdown")} target="_blank" rel="noreferrer">
                  MD
                </a>
                <Link to={`/live?sermonId=${row.id}`}>View</Link>
              </Space>
            ),
          },
        ]}
      />
    </Card>
  );
}