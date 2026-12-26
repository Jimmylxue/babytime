import { Layout, Menu, Button, Space, Typography, Drawer, Grid } from 'antd';
import { useEffect, useState } from 'react';
import {
	DashboardOutlined,
	SmileOutlined,
	TeamOutlined,
	BarChartOutlined,
	AppstoreOutlined,
	GlobalOutlined,
	NotificationOutlined,
	BellOutlined,
	SafetyCertificateOutlined,
	TrophyOutlined,
	SettingOutlined,
	LogoutOutlined,
	WalletOutlined,
	BulbOutlined,
	MenuOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { clearAuth, getUsername } from '../auth';

const { Header, Sider, Content } = Layout;

const MENU_ITEMS = [
	{ key: '/', icon: <DashboardOutlined />, label: '数据看板' },
	{ key: '/babies', icon: <SmileOutlined />, label: '宝宝列表' },
	{ key: '/users', icon: <TeamOutlined />, label: '用户列表' },
	{ key: '/analytics', icon: <BarChartOutlined />, label: '数据分析' },
	{ key: '/milestones', icon: <TrophyOutlined />, label: '成长里程碑' },
	{ key: '/community', icon: <GlobalOutlined />, label: '育娃圈' },
	{ key: '/mini-apps', icon: <AppstoreOutlined />, label: '小应用' },
	{ key: '/feature-requests', icon: <BulbOutlined />, label: '需求征集' },
	{ key: '/expense', icon: <WalletOutlined />, label: '养娃账本' },
	{ key: '/settings', icon: <SettingOutlined />, label: '系统设置' },
	{ key: '/announcements', icon: <NotificationOutlined />, label: '公告管理' },
	{ key: '/notifications', icon: <BellOutlined />, label: '订阅消息' },
	{ key: '/ops', icon: <SafetyCertificateOutlined />, label: '运维看板' },
];

export default function AdminLayout() {
	const navigate = useNavigate();
	const location = useLocation();
	const username = getUsername();
	const screens = Grid.useBreakpoint();
	const isMobile = !screens.md;
	const [menuOpen, setMenuOpen] = useState(false);
	useEffect(() => { if (!isMobile) setMenuOpen(false); }, [isMobile]);
	useEffect(() => { setMenuOpen(false); }, [location.pathname]);
	// 宝宝详情页路径为 /babies/:id，高亮仍落在「宝宝列表」菜单上；
	// 看板卡片跳出的明细页（活跃用户/记录/照片库）高亮回「数据看板」
	const DASHBOARD_DETAIL_ROUTES = ['/active-users', '/records', '/photos'];
	const selectedKey = location.pathname.startsWith('/babies')
		? '/babies'
		: location.pathname.startsWith('/users/')
			? '/users'
		: DASHBOARD_DETAIL_ROUTES.includes(location.pathname)
			? '/'
			: location.pathname;

	const handleLogout = () => {
		clearAuth();
		navigate('/login', { replace: true });
	};
	const menu = (
		<Menu theme="dark" mode="inline" selectedKeys={[selectedKey]} items={MENU_ITEMS}
			onClick={({ key }) => { setMenuOpen(false); navigate(key); }} />
	);

	return (
		<Layout className="admin-shell">
			<Sider className="admin-sider" theme="dark" width={200}>
				<div className="admin-logo">育娃手记 · 后台</div>
				<div className="admin-menu-scroll">
					{menu}
				</div>
			</Sider>
			<Drawer className="admin-mobile-drawer" placement="left" width={264} open={menuOpen && isMobile}
				onClose={() => setMenuOpen(false)} title="育娃手记 · 管理后台">
				{menu}
				<div className="admin-drawer-account">
					<Typography.Text>管理员：{username}</Typography.Text>
					<Button icon={<LogoutOutlined />} onClick={handleLogout}>退出登录</Button>
				</div>
			</Drawer>
			<Layout className="admin-main">
				<Header className="admin-header">
					<div className="admin-mobile-heading">
						<Button type="text" icon={<MenuOutlined />} aria-label="打开导航菜单" onClick={() => setMenuOpen(true)} />
						<span>{MENU_ITEMS.find(item => item.key === selectedKey)?.label || '管理后台'}</span>
					</div>
					<Space className="admin-desktop-account">
						<Typography.Text type="secondary">管理员：{username}</Typography.Text>
						<Button icon={<LogoutOutlined />} onClick={handleLogout}>
							退出登录
						</Button>
					</Space>
				</Header>
				<Content className="admin-content">
					<Outlet />
				</Content>
			</Layout>
		</Layout>
	);
}
