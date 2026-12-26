import { useCallback, useEffect, useState } from 'react';
import {
	Button,
	Drawer,
	Input,
	Modal,
	Select,
	Space,
	Table,
	Tag,
	Typography,
	message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { apiDelete, apiGet, apiPut } from '../api/client';

type Status =
	| 'evaluating'
	| 'planned'
	| 'in_progress'
	| 'shipped'
	| 'not_planned'
	| 'hidden';

interface FeatureRequest {
	id: string;
	category: 'idea' | 'improvement' | 'problem';
	title: string;
	content: string;
	status: Status;
	officialReply: string | null;
	replyUpdatedAt: string | null;
	createdAt: string;
	author: { nickname: string; avatar: string | null };
	voteCount: number;
}

interface Result {
	items: FeatureRequest[];
	total: number;
	page: number;
	pageSize: number;
	hasMore: boolean;
}

const STATUS: Record<Status, { label: string; color: string }> = {
	evaluating: { label: '评估中', color: 'gold' },
	planned: { label: '已排期', color: 'blue' },
	in_progress: { label: '开发中', color: 'processing' },
	shipped: { label: '已上线', color: 'green' },
	not_planned: { label: '暂不采纳', color: 'default' },
	hidden: { label: '已隐藏', color: 'red' },
};

const CATEGORY = {
	idea: '新功能',
	improvement: '体验优化',
	problem: '问题反馈',
};
const STATUS_OPTIONS = Object.entries(STATUS).map(([value, item]) => ({
	value,
	label: item.label,
}));

export default function FeatureRequests() {
	const [items, setItems] = useState<FeatureRequest[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const [status, setStatus] = useState('all');
	const [keyword, setKeyword] = useState('');
	const [search, setSearch] = useState('');
	const [loading, setLoading] = useState(false);
	const [editing, setEditing] = useState<FeatureRequest>();
	const [editStatus, setEditStatus] = useState<Status>('evaluating');
	const [reply, setReply] = useState('');
	const [saving, setSaving] = useState(false);
	const [deleteTarget, setDeleteTarget] = useState<FeatureRequest>();
	const [deleting, setDeleting] = useState(false);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await apiGet<Result>('/feature-requests', {
				page,
				pageSize,
				status,
				keyword: search,
			});
			setItems(data.items);
			setTotal(data.total);
			if (page > 1 && !data.items.length) {
				setPage(Math.max(1, Math.ceil(data.total / pageSize)));
			}
		} catch {
			// apiGet 已提示加载失败，保留当前列表。
		} finally {
			setLoading(false);
		}
	}, [page, pageSize, status, search]);

	useEffect(() => {
		void load();
	}, [load]);

	const openEdit = (item: FeatureRequest) => {
		setEditing(item);
		setEditStatus(item.status);
		setReply(item.officialReply || '');
	};

	const save = async () => {
		if (!editing || saving) return;
		setSaving(true);
		try {
			await apiPut(`/feature-requests/${editing.id}`, {
				status: editStatus,
				officialReply: reply,
			});
			message.success('已更新，公开用户会看到新的进展');
			setEditing(undefined);
			await load();
		} catch (error) {
			message.error((error as Error).message || '保存失败');
		} finally {
			setSaving(false);
		}
	};

	const remove = async () => {
		if (!deleteTarget || deleting) return;
		setDeleting(true);
		try {
			await apiDelete(`/feature-requests/${encodeURIComponent(deleteTarget.id)}`);
			setDeleteTarget(undefined);
			message.success('需求已删除');
		} catch (error) {
			message.error((error as Error).message || '删除失败');
			return;
		} finally {
			setDeleting(false);
		}
		setItems((previous) => previous.filter((item) => item.id !== deleteTarget.id));
		setTotal((previous) => Math.max(0, previous - 1));
		await load();
	};

	const columns: ColumnsType<FeatureRequest> = [
		{
			title: '需求',
			key: 'title',
			render: (_, item) => (
				<Space direction="vertical" size={2} style={{ maxWidth: 500 }}>
					<Space size={6}>
						<Tag>{CATEGORY[item.category] || item.category}</Tag>
						<Typography.Text strong>{item.title}</Typography.Text>
					</Space>
					<Typography.Text
						type="secondary"
						ellipsis={{ tooltip: item.content }}
						style={{ maxWidth: 480 }}
					>
						{item.content}
					</Typography.Text>
				</Space>
			),
		},
		{ title: '提交者', dataIndex: ['author', 'nickname'], width: 110 },
		{ title: '附议', dataIndex: 'voteCount', width: 70 },
		{
			title: '状态',
			dataIndex: 'status',
			width: 100,
			render: (value: Status) => (
				<Tag color={STATUS[value]?.color}>{STATUS[value]?.label || value}</Tag>
			),
		},
		{
			title: '提交时间',
			dataIndex: 'createdAt',
			width: 145,
			render: (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm'),
		},
		{
			title: '操作',
			key: 'action',
			width: 140,
			render: (_, item) => (
				<Space size={8}>
					<Button type="link" size="small" onClick={() => openEdit(item)}>
						处理
					</Button>
					<Button type="link" size="small" danger onClick={() => setDeleteTarget(item)}>
						删除
					</Button>
				</Space>
			),
		},
	];

	return (
		<>
			<Space style={{ marginBottom: 16 }} wrap>
				<Select
					value={status}
					onChange={(value) => {
						setStatus(value);
						setPage(1);
					}}
					options={[{ value: 'all', label: '全部状态' }, ...STATUS_OPTIONS]}
					style={{ width: 140 }}
				/>
				<Input.Search
					value={keyword}
					onChange={(event) => setKeyword(event.target.value)}
					allowClear
					placeholder="搜索标题或说明"
					onSearch={(value) => {
						setSearch(value.trim());
						setPage(1);
					}}
					style={{ width: 260 }}
				/>
				<Typography.Text type="secondary">共 {total} 条需求</Typography.Text>
			</Space>
			<Table
				rowKey="id"
				columns={columns}
				dataSource={items}
				loading={loading}
				scroll={{ x: 900 }}
				pagination={{
					current: page,
					pageSize,
					total,
					showSizeChanger: true,
					onChange: (nextPage, nextSize) => {
						setPage(nextPage);
						setPageSize(nextSize);
					},
				}}
			/>
			<Modal
				title="永久删除这条需求？"
				open={!!deleteTarget}
				okText="永久删除"
				okButtonProps={{ danger: true }}
				confirmLoading={deleting}
				cancelText="取消"
				cancelButtonProps={{ disabled: deleting }}
				onCancel={() => !deleting && setDeleteTarget(undefined)}
				onOk={() => void remove()}
			>
				<Typography.Paragraph strong>{deleteTarget?.title}</Typography.Paragraph>
				需求、附议和官方回复将一并删除，无法恢复。如需暂时下架，请在「处理」中选择「已隐藏」。
			</Modal>
			<Drawer
				title="处理需求"
				width={560}
				open={!!editing}
				onClose={() => setEditing(undefined)}
				extra={
					<Button type="primary" loading={saving} onClick={() => void save()}>
						保存并公开
					</Button>
				}
			>
				{editing && (
					<Space direction="vertical" size={18} style={{ width: '100%' }}>
						<div>
							<Tag>{CATEGORY[editing.category]}</Tag>
							<Typography.Title level={4} style={{ marginTop: 8 }}>
								{editing.title}
							</Typography.Title>
							<Typography.Text type="secondary">
								{editing.author.nickname} ·{' '}
								{dayjs(editing.createdAt).format('YYYY-MM-DD HH:mm')} ·{' '}
								{editing.voteCount} 人附议
							</Typography.Text>
						</div>
						<Typography.Paragraph
							style={{
								whiteSpace: 'pre-wrap',
								background: '#fafafa',
								padding: 16,
								borderRadius: 8,
							}}
						>
							{editing.content}
						</Typography.Paragraph>
						<div>
							<Typography.Text strong>公开进展</Typography.Text>
							<Select
								value={editStatus}
								onChange={setEditStatus}
								options={STATUS_OPTIONS}
								style={{ width: '100%', marginTop: 8 }}
							/>
							<Typography.Text type="secondary">
								“已隐藏”会让需求从所有公开列表和详情中消失，可随时恢复。
							</Typography.Text>
						</div>
						<div>
							<Typography.Text strong>官方回复（公开）</Typography.Text>
							<Input.TextArea
								value={reply}
								onChange={(event) => setReply(event.target.value)}
								maxLength={2000}
								showCount
								rows={8}
								placeholder="说明是否采纳、下一步计划或需要补充的信息。留空可清除回复。"
								style={{ marginTop: 8 }}
							/>
						</div>
					</Space>
				)}
			</Drawer>
		</>
	);
}
