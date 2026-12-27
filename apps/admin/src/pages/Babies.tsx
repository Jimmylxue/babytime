import { useCallback, useEffect, useState } from 'react';
import { Avatar, Card, Input, Select, Table, Typography } from 'antd';
import { Link, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { apiGet } from '../api/client';
import { GENDER_LABELS, formatAge } from '../constants';
import type { BabyListItem } from '../types';

const SORT_OPTIONS = [
	{ label: '按最近记录', value: 'active' },
	{ label: '按记录数', value: 'records' },
	{ label: '按创建时间', value: 'created' },
];

/** 建档时间筛选；看板「今日新增宝宝」卡片会带 ?created=today 直接落到今日列表 */
type CreatedFilter = 'all' | 'today' | 'week';

const CREATED_OPTIONS = [
	{ label: '全部时间', value: 'all' },
	{ label: '今日新建', value: 'today' },
	{ label: '近 7 日新建', value: 'week' },
];

export default function Babies() {
	const [searchParams] = useSearchParams();
	const [list, setList] = useState<BabyListItem[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const [keyword, setKeyword] = useState('');
	const [sort, setSort] = useState('active');
	const [created, setCreated] = useState<CreatedFilter>(() => {
		const value = searchParams.get('created');
		return value === 'today' || value === 'week' ? value : 'all';
	});
	const [loading, setLoading] = useState(false);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await apiGet<{ list: BabyListItem[]; total: number }>('/babies', {
				page,
				pageSize,
				keyword: keyword || undefined,
				sort,
				created: created === 'all' ? undefined : created,
			});
			setList(data.list);
			setTotal(data.total);
		} finally {
			setLoading(false);
		}
	}, [page, pageSize, keyword, sort, created]);

	useEffect(() => {
		load();
	}, [load]);

	const columns = [
		{
			title: '宝宝',
			dataIndex: 'name',
			width: 148,
			render: (_: string, record: BabyListItem) => (
				<Link to={`/babies/${record.id}`}>
					<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
						<Avatar src={record.avatar || undefined}>{(record.name || '宝')[0]}</Avatar>
						<div>
							<div>{record.name}</div>
							<ShortId id={record.id} />
						</div>
					</div>
				</Link>
			),
		},
		{
			title: '家长',
			dataIndex: 'parent',
			width: 121,
			render: (parent: BabyListItem['parent']) => parent?.id
				? <Link to={`/users/${encodeURIComponent(parent.id)}`}>
					<div>{parent.nickname || '微信用户'}</div>
					<ShortId id={parent.id} />
				</Link>
				: '-',
		},
		{
			title: '性别/月龄',
			dataIndex: 'gender',
			width: 96,
			render: (gender: string, record: BabyListItem) => (
				<>
					<div>{GENDER_LABELS[gender] ?? gender}</div>
					<Typography.Text type="secondary">{formatAge(record.birthday)}</Typography.Text>
				</>
			),
		},
		{ title: '家庭成员', dataIndex: 'familyCount', width: 96, align: 'center' as const },
		{ title: '记录数', dataIndex: 'recordCount', width: 80, align: 'center' as const },
		{ title: '照片数', dataIndex: 'photoCount', width: 80, align: 'center' as const },
		{
			title: '建档时间',
			dataIndex: 'createdAt',
			width: 170,
			render: (v: string) => dayjs(v).format('YYYY-MM-DD HH:mm:ss'),
		},
		{
			title: '最近记录时间',
			dataIndex: 'lastRecordAt',
			width: 189,
			render: (v: string | null) =>
				v ? (
					<span>
						{dayjs(v).format('YYYY-MM-DD HH:mm')}
						<TagQuiet days={dayjs().diff(dayjs(v), 'day')} />
					</span>
				) : (
					<span style={{ color: '#999' }}>暂无记录</span>
				),
		},
	];

	return (
		<Card
			title="宝宝列表"
			extra={
				<div style={{ display: 'flex', gap: 8 }}>
					<Select
						value={created}
						options={CREATED_OPTIONS}
						style={{ width: 130 }}
						onChange={(value) => {
							setPage(1);
							setCreated(value);
						}}
					/>
					<Select value={sort} onChange={(v) => setSort(v)} options={SORT_OPTIONS} style={{ width: 140 }} />
					<Input.Search
						allowClear
						placeholder="按宝宝/家长昵称搜索"
						style={{ width: 220 }}
						onSearch={(value) => {
							setPage(1);
							setKeyword(value.trim());
						}}
					/>
				</div>
			}
		>
			<Table
				rowKey="id"
				columns={columns}
				dataSource={list}
				scroll={{ x: 980 }}
				loading={loading}
				pagination={{
					current: page,
					pageSize,
					total,
					showSizeChanger: true,
					showTotal: (t) => `共 ${t} 份档案`,
					onChange: (nextPage, nextPageSize) => {
						setPage(nextPage);
						setPageSize(nextPageSize);
					},
				}}
			/>
		</Card>
	);
}

function ShortId({ id }: { id: string }) {
	return <Typography.Text type="secondary" title={id} style={{ fontSize: 12 }}>ID {id.slice(0, 8)}</Typography.Text>;
}

function TagQuiet({ days }: { days: number }) {
	if (days < 7) {
		return <span style={{ marginLeft: 8, fontSize: 12, color: '#52c41a' }}>{days} 天前</span>;
	}
	if (days < 30) {
		return <span style={{ marginLeft: 8, fontSize: 12, color: '#faad14' }}>{days} 天前</span>;
	}
	return <span style={{ marginLeft: 8, fontSize: 12, color: '#ff4d4f' }}>{days} 天前</span>;
}
