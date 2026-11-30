import { Layout, Menu } from "antd";
import {
  BookOutlined,
  DashboardOutlined,
  FolderOpenOutlined,
  PlayCircleOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { Link, Outlet, useLocation } from "react-router-dom";

const { Header, Sider, Content } = Layout;

const items = [
  { key: "/", icon: <DashboardOutlined />, label: <Link to="/">Dashboard</Link> },
  { key: "/live", icon: <PlayCircleOutlined />, label: <Link to="/live">Live Sermon</Link> },
  { key: "/scripture", icon: <BookOutlined />, label: <Link to="/scripture">Scripture Explorer</Link> },
  { key: "/archive", icon: <FolderOpenOutlined />, label: <Link to="/archive">Archive</Link> },
  { key: "/settings", icon: <SettingOutlined />, label: <Link to="/settings">Settings</Link> },
];

export function AppLayout() {
  const location = useLocation();
  const selected = items.find((i) => i.key === location.pathname)?.key ?? "/";

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider breakpoint="lg" collapsedWidth={64}>
        <div
          style={{
            color: "#fff",
            padding: "16px",
            fontWeight: 700,
            fontSize: 15,
            lineHeight: 1.3,
          }}
        >
          Sermon Assistant
        </div>
        <Menu theme="dark" mode="inline" selectedKeys={[selected]} items={items} />
      </Sider>
      <Layout>
        <Header style={{ background: "#fff", padding: "0 24px", fontWeight: 600 }}>
          Church Media — Live capture &amp; scripture tools
        </Header>
        <Content style={{ margin: 16, background: "#f5f5f5", minHeight: 280 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}