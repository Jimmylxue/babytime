import { useCallback, useEffect, useState } from 'react';
import { Avatar, Button, Card, Input, Space, Table, Tag, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { apiGet } from '../api/client';
import type { ActiveUserItem, ActiveUserListResult } from '../types';

export default function ActiveUsers() {
	const navigate = useNavigate();
	const [list, setList] = useState<ActiveUserItem[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const [keyword, setKeyword] = useState('');
	const [loading, setLoading] = useState(false);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await apiGet<ActiveUserListResult>('/stats/active-users', {
				page,
				pageSize,
				keyword: keyword || undefined,
			});
			setList(data.list);
			setTotal(data.total);
		} finally {
			setLoading(false);
		}
	}, [page, pageSize, keyword]);

	useEffect(() => {
		load();
	}, [load]);

	const columns: ColumnsType<ActiveUserItem> = [
		{
			title: '用户',
			dataIndex: 'nickname',
			width: 200,
			render: (_, record) => (
				<Space>
					<Avatar src={record.avatar || undefined}>{(record.nickname || '微')[0]}</Avatar>
					<span>{record.nickname || '微信用户'}</span>
				</Space>
			),
		},
		{ title: 'OpenID', dataIndex: 'openId', width: 150, render: (value: string | null) => value || '-' },
		{ title: '今日记录数', dataIndex: 'recordCount', width: 100, align: 'center' },
		{
			title: '今日首次操作',
			dataIndex: 'firstAt',
			width: 165,
			render: (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm'),
		},
		{
			title: '最近一次操作',
			dataIndex: 'lastAt',
			width: 165,
			render: (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm'),
		},
		{
			title: '今日记录的宝宝',
			dataIndex: 'babies',
			render: (babies: ActiveUserItem['babies']) => (
				<Space wrap size={[4, 4]}>
					{babies.map((baby) => (
						<Tag
							key={baby.id}
							color="blue"
							style={{ cursor: 'pointer', marginInlineEnd: 0 }}
							onClick={() => navigate(`/babies/${baby.id}`)}
						>
							{baby.name || '未命名'} · {baby.count} 条
						</Tag>
					))}
				</Space>
			),
		},
	];

	return (
		<div>
			<Button
				icon={<ArrowLeftOutlined />}
				type="text"
				style={{ marginBottom: 12 }}
				onClick={() => navigate('/')}
			>
				返回数据看板
			</Button>

			<Card
				title="今日活跃用户"
				extra={
					<Input.Search
						allowClear
						placeholder="按用户昵称搜索"
						style={{ width: 240 }}
						onSearch={(value) => {
							setPage(1);
							setKeyword(value.trim());
						}}
					/>
				}
			>
				<Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
					活跃口径：今天产生过记录的用户（家人代记的记录计入实际操作人），与看板「今日活跃用户」一致；点宝宝标签可跳转宝宝详情。
				</Typography.Paragraph>
				<Table
					rowKey="userId"
					columns={columns}
					dataSource={list}
					loading={loading}
					scroll={{ x: 990 }}
					pagination={{
						current: page,
						pageSize,
						total,
						showSizeChanger: true,
						showTotal: (value) => `共 ${value} 位活跃用户`,
						onChange: (nextPage, nextPageSize) => {
							setPage(nextPage);
							setPageSize(nextPageSize);
						},
					}}
				/>
			</Card>
		</div>
	);
}
