import { useEffect, useState } from 'react';
import { Avatar, Button, Card, Col, Descriptions, Empty, List, Result, Row, Spin, Statistic, Tag, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { apiGet } from '../api/client';
import { formatAge, formatSourceLabel, GENDER_LABELS } from '../constants';
import type { UserBabyItem, UserDetail } from '../types';

const roles: Record<string, string> = {
	father: '爸爸', mother: '妈妈', grandfather: '爷爷', grandmother: '奶奶', other: '其他家人',
};
const accessLabels: Record<string, string> = { owner: '管理', editor: '可记录', viewer: '仅查看' };

function BabyList({ babies, joined = false }: { babies: UserBabyItem[]; joined?: boolean }) {
	if (!babies.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={joined ? '暂无加入的家庭' : '尚未创建宝宝档案'} />;
	return (
		<List
			dataSource={babies}
			renderItem={(baby) => {
				const member = baby as UserDetail['joinedBabies'][number];
				return (
					<List.Item>
						<Link to={`/babies/${encodeURIComponent(baby.id)}`} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minWidth: 0 }}>
							<Avatar src={baby.avatar || undefined}>{(baby.name || '宝')[0]}</Avatar>
							<div style={{ minWidth: 0, flex: 1 }}>
								<div>{baby.name || '宝宝'}</div>
								<Typography.Text type="secondary">{GENDER_LABELS[baby.gender] || baby.gender} · {baby.birthday ? formatAge(baby.birthday) : '年龄未知'}</Typography.Text>
							</div>
							{joined && <div><Tag>{roles[member.role] || member.role || '家人'}</Tag><Tag>{accessLabels[member.accessLevel] || member.accessLevel || '未知'}</Tag></div>}
						</Link>
					</List.Item>
				);
			}}
		/>
	);
}

export default function UserDetailPage() {
	const { id } = useParams<{ id: string }>();
	const navigate = useNavigate();
	const [data, setData] = useState<UserDetail>();
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let active = true;
		setData(undefined);
		setLoading(true);
		setFailed(false);
		if (!id) { setLoading(false); setFailed(true); return; }
		apiGet<UserDetail>(`/users/${encodeURIComponent(id)}`)
			.then(result => { if (active) setData(result); })
			.catch(() => { if (active) setFailed(true); })
			.finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [id]);
	const back = () => window.history.state?.idx > 0 ? navigate(-1) : navigate('/users', { replace: true });
	const date = (value: string | null | undefined) => value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '暂无';
	return (
		<div>
			<Button icon={<ArrowLeftOutlined />} onClick={back} style={{ marginBottom: 16 }}>返回</Button>
			{loading ? <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div> : failed || !data ? (
				<Result status="warning" title="用户详情加载失败" subTitle="用户可能已注销，或网络暂时不可用。" extra={<Button onClick={() => navigate('/users')}>返回用户列表</Button>} />
			) : (
				<>
					<Card style={{ marginBottom: 16 }}>
						<div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
							<Avatar size={56} src={data.user.avatar || undefined}>{(data.user.nickname || '微')[0]}</Avatar>
							<div><Typography.Title level={4} style={{ margin: 0 }}>{data.user.nickname || '微信用户'}</Typography.Title><Typography.Text type="secondary">用户详情</Typography.Text></div>
						</div>
						<Descriptions column={{ xs: 1, sm: 2, md: 3 }} size="small">
							<Descriptions.Item label="用户 ID"><Typography.Text copyable={{ text: data.user.id }} style={{ wordBreak: 'break-all' }}>{data.user.id}</Typography.Text></Descriptions.Item>
							<Descriptions.Item label="OpenID">{data.user.openId || '暂无'}</Descriptions.Item>
							<Descriptions.Item label="用户来源">{formatSourceLabel(data.user.acquisitionSource || null)}</Descriptions.Item>
							<Descriptions.Item label="注册时间">{date(data.user.createdAt)}</Descriptions.Item>
							<Descriptions.Item label="最近使用">{date(data.user.lastSeenAt)}</Descriptions.Item>
						</Descriptions>
					</Card>
					<Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
						<Col xs={12} md={8}><Card><Statistic title="创建的宝宝" value={data.user.babyCount} /></Card></Col>
						<Col xs={12} md={8}><Card><Statistic title="加入的家庭" value={data.joinedBabies.length} /></Card></Col>
						<Col xs={24} md={8}><Card><Statistic title="名下宝宝的记录" value={data.user.recordCount} /><Typography.Text type="secondary" style={{ fontSize: 12 }}>包含家庭成员添加的记录</Typography.Text></Card></Col>
					</Row>
					<Row gutter={[16, 16]}>
						<Col xs={24} lg={12}><Card title={`创建的宝宝（${data.ownedBabies.length}）`}><BabyList babies={data.ownedBabies} /></Card></Col>
						<Col xs={24} lg={12}><Card title={`加入的家庭（${data.joinedBabies.length}）`}><BabyList babies={data.joinedBabies} joined /></Card></Col>
					</Row>
				</>
			)}
		</div>
	);
}
