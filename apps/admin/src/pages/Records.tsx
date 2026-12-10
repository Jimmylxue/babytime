import { useCallback, useEffect, useState } from 'react';
import { Button, Card, DatePicker, Input, Select, Table, Tag, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { type Dayjs } from 'dayjs';
import { Link, useNavigate } from 'react-router-dom';
import { apiGet } from '../api/client';
import { DIAPER_STATUS_LABELS, FEEDING_METHOD_LABELS, RECORD_TYPE_LABELS } from '../constants';
import type { AdminRecordItem, AdminRecordListResult } from '../types';

const TYPE_OPTIONS = [
	{ label: '全部类型', value: '' },
	...Object.entries(RECORD_TYPE_LABELS).map(([value, label]) => ({ label, value })),
];

/** 一行看懂这条记录记了什么：按类型取关键字段，再补时长与备注 */
function summaryOf(record: AdminRecordItem): string {
	const parts: string[] = [];
	switch (record.type) {
		case 'feeding':
			if (record.feedingMethod) {
				parts.push(FEEDING_METHOD_LABELS[record.feedingMethod] ?? record.feedingMethod);
			}
			break;
		case 'diaper':
			if (record.diaperStatus) {
				parts.push(DIAPER_STATUS_LABELS[record.diaperStatus] ?? record.diaperStatus);
			}
			break;
		case 'food':
			if (record.foodName) parts.push(record.foodName);
			break;
		case 'temperature':
			if (record.temperature != null) parts.push(`${record.temperature}℃`);
			break;
		case 'height_weight':
			if (record.height != null) parts.push(`${record.height}cm`);
			if (record.weight != null) parts.push(`${record.weight}kg`);
			break;
		case 'medicine':
			if (record.medicineName) parts.push(record.medicineName);
			if (record.medicineDose) parts.push(record.medicineDose);
			break;
		case 'vaccine':
			if (record.vaccineName) parts.push(record.vaccineName);
			if (record.vaccineDose != null) parts.push(`第 ${record.vaccineDose} 剂`);
			break;
		case 'outdoor':
			parts.push(record.outdoorLocation || '户外活动');
			break;
		default:
			break;
	}
	if ((record.type === 'feeding' || record.type === 'water') && record.amount != null) {
		parts.push(`${record.amount}ml`);
	}
	if (record.duration != null) parts.push(`${record.duration} 分钟`);
	if (record.note) parts.push(record.note);
	return parts.join(' · ') || '-';
}

export default function Records() {
	const navigate = useNavigate();
	const [list, setList] = useState<AdminRecordItem[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const [keyword, setKeyword] = useState('');
	const [type, setType] = useState('');
	// 默认不限时间（与卡片「累计记录」口径一致），需要时再缩小日期区间
	const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);
	const [loading, setLoading] = useState(false);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await apiGet<AdminRecordListResult>('/stats/records', {
				page,
				pageSize,
				keyword: keyword || undefined,
				type: type || undefined,
				from: range ? range[0].format('YYYY-MM-DD') : undefined,
				to: range ? range[1].format('YYYY-MM-DD') : undefined,
			});
			setList(data.list);
			setTotal(data.total);
		} finally {
			setLoading(false);
		}
	}, [page, pageSize, keyword, type, range]);

	useEffect(() => {
		load();
	}, [load]);

	const columns: ColumnsType<AdminRecordItem> = [
		{
			title: '记录时间',
			dataIndex: 'startTime',
			width: 185,
			render: (value: string, record) => (
				<div>
					<div>{dayjs(value).format('YYYY-MM-DD HH:mm')}</div>
					{record.endTime && (
						<div style={{ fontSize: 12, color: '#999' }}>
							至 {dayjs(record.endTime).format('YYYY-MM-DD HH:mm')}
						</div>
					)}
				</div>
			),
		},
		{
			title: '类型',
			dataIndex: 'type',
			width: 90,
			render: (value: string) => <Tag>{RECORD_TYPE_LABELS[value] ?? value}</Tag>,
		},
		{
			title: '宝宝',
			dataIndex: 'babyName',
			width: 150,
			render: (_, record) => (
				<Link to={`/babies/${record.babyId}`}>{record.babyName || '未命名'}</Link>
			),
		},
		{
			title: '记录人',
			dataIndex: 'actorNickname',
			width: 130,
			render: (value: string | null) => value || <Typography.Text type="secondary">已注销/未知</Typography.Text>,
		},
		{
			title: '内容',
			key: 'summary',
			render: (_, record) => (
				<Typography.Text ellipsis={{ tooltip: summaryOf(record) }}>{summaryOf(record)}</Typography.Text>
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
				title="记录明细"
				extra={
					<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
						<DatePicker.RangePicker
							value={range}
							placeholder={['开始日期', '结束日期']}
							disabledDate={(current) => current && current.isAfter(dayjs(), 'day')}
							onChange={(dates) => {
								setPage(1);
								setRange(dates && dates[0] && dates[1] ? [dates[0], dates[1]] : null);
							}}
						/>
						<Select
							value={type}
							options={TYPE_OPTIONS}
							style={{ width: 130 }}
							onChange={(value) => {
								setPage(1);
								setType(value);
							}}
						/>
						<Input.Search
							allowClear
							placeholder="搜索宝宝或记录人"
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
					loading={loading}
					scroll={{ x: 900 }}
					pagination={{
						current: page,
						pageSize,
						total,
						showSizeChanger: true,
						showTotal: (value) => `共 ${value} 条记录`,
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
