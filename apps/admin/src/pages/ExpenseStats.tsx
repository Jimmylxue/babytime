import { useEffect, useState } from 'react';
import { Alert, Card, Col, Progress, Row, Statistic, Table, Typography } from 'antd';
import ReactECharts from 'echarts-for-react';
import { apiGet } from '../api/client';
import type { ExpenseEventStat, ExpenseMetrics } from '../types';

const EVENT_ROWS: { key: keyof NonNullable<ExpenseMetrics['events7']>; label: string; hint: string }[] = [
	{ key: 'open', label: '打开账本', hint: '账本首页到达（tool_view）' },
	{ key: 'click', label: '入口点击', hint: '我的页 / 发现页入口（tool_click）' },
	{ key: 'add', label: '记一笔', hint: '新增成功（expense_add）' },
	{ key: 'edit', label: '编辑一笔', hint: '编辑成功（expense_edit）' },
	{ key: 'delete', label: '删除一笔', hint: '删除成功（expense_delete）' },
	{ key: 'export', label: '导出 Excel', hint: '导出成功（expense_export）' },
	{ key: 'budgetSet', label: '设置预算', hint: '设置/清除每月预算（expense_budget_set）' },
];

export default function ExpenseStats() {
	const [metrics, setMetrics] = useState<ExpenseMetrics>();
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		apiGet<ExpenseMetrics>('/stats/expense')
			.then(setMetrics)
			.finally(() => setLoading(false));
	}, []);

	if (!loading && metrics && !metrics.available) {
		return (
			<Card title="养娃账本使用情况" className="chart-card">
				<Alert
					type="error"
					showIcon
					message="账本数据表尚未初始化"
					description="生产环境请先执行 docs/sql/expense-2026-11.sql（expenses + expense_budgets 两张表），再部署服务端。"
				/>
			</Card>
		);
	}

	const totals = metrics?.totals;
	const funnel = metrics?.funnel;
	const events7 = metrics?.events7;

	return (
		<div>
			{metrics && !metrics.enabled && (
				<Alert
					type="warning"
					showIcon
					style={{ marginBottom: 16 }}
					message="养娃账本当前处于关闭状态"
					description="后台「系统设置 → 养娃账本」已关闭，或「一键提审模式」开启中。小程序入口已隐藏，以下为历史存量数据。"
				/>
			)}

			<Card title="养娃账本使用情况" className="chart-card" style={{ marginBottom: 16 }}>
				<Typography.Paragraph type="secondary">
					只统计「有多少人用、记了多少笔」；后台不展示任何单笔金额、项目名或备注。
					记账用户按实际操作人（actor_user_id）去重，家人代记算实际记账人。
				</Typography.Paragraph>
				<Row gutter={[16, 16]}>
					<Col xs={12} md={8} lg={4}>
						<Statistic title="记账用户（累计）" value={totals?.totalUsers ?? 0} suffix=" 人" />
					</Col>
					<Col xs={12} md={8} lg={4}>
						<Statistic title="近 7 日记账用户" value={totals?.users7 ?? 0} suffix=" 人" />
					</Col>
					<Col xs={12} md={8} lg={4}>
						<Statistic title="累计笔数" value={totals?.totalRecords ?? 0} suffix=" 笔" />
					</Col>
					<Col xs={12} md={8} lg={4}>
						<Statistic title="近 7 日笔数" value={totals?.records7 ?? 0} suffix=" 笔" />
					</Col>
					<Col xs={12} md={8} lg={4}>
						<Statistic title="设置预算的宝宝" value={totals?.budgets ?? 0} suffix=" 个" />
					</Col>
					<Col xs={12} md={8} lg={4}>
						<Statistic title="近 7 日导出用户" value={events7?.export.users ?? 0} suffix=" 人" />
					</Col>
				</Row>
			</Card>

			<Card title="7 日转化漏斗" className="chart-card" style={{ marginBottom: 16 }}>
				<Row gutter={[24, 16]}>
					<Col xs={24} md={8}>
						<Typography.Text strong>打开账本</Typography.Text>
						<Statistic value={funnel?.openUsers7 ?? 0} suffix=" 人" />
						<Progress percent={100} showInfo={false} strokeColor="#ff85c0" />
					</Col>
					<Col xs={24} md={8}>
						<Typography.Text strong>记一笔</Typography.Text>
						<Statistic value={funnel?.recordUsers7 ?? 0} suffix=" 人" />
						<Progress
							percent={funnel?.recordRate ?? 0}
							strokeColor="#ffa940"
							format={(value) => `${value ?? 0}%`}
						/>
						<Typography.Text type="secondary" style={{ fontSize: 12 }}>
							记账 / 打开
						</Typography.Text>
					</Col>
					<Col xs={24} md={8}>
						<Typography.Text strong>导出 Excel</Typography.Text>
						<Statistic value={funnel?.exportUsers7 ?? 0} suffix=" 人" />
						<Progress
							percent={funnel?.exportRate ?? 0}
							strokeColor="#69b1ff"
							format={(value) => `${value ?? 0}%`}
						/>
						<Typography.Text type="secondary" style={{ fontSize: 12 }}>
							导出 / 记账
						</Typography.Text>
					</Col>
				</Row>
			</Card>

			<Card
				title="近 14 天记账趋势"
				className="chart-card"
				style={{ marginBottom: 16 }}
				extra={<Typography.Text type="secondary">笔数 / 记账用户</Typography.Text>}
			>
				<ReactECharts
					option={{
						tooltip: { trigger: 'axis' },
						legend: { data: ['记账笔数', '记账用户'] },
						grid: { left: 40, right: 24, top: 36, bottom: 28 },
						xAxis: {
							type: 'category',
							data: (metrics?.daily14 ?? []).map((d) => d.date.slice(5)),
						},
						yAxis: { type: 'value', minInterval: 1 },
						series: [
							{
								name: '记账笔数',
								type: 'bar',
								data: (metrics?.daily14 ?? []).map((d) => d.records),
								itemStyle: { color: '#ff85c0' },
								barMaxWidth: 18,
							},
							{
								name: '记账用户',
								type: 'line',
								smooth: true,
								data: (metrics?.daily14 ?? []).map((d) => d.users),
								itemStyle: { color: '#69b1ff' },
							},
						],
					}}
					style={{ height: 260 }}
					notMerge
				/>
			</Card>

			<Card title="7 日行为明细" className="chart-card" style={{ marginBottom: 16 }}>
				<Table<{ key: string; label: string; hint: string; stat: ExpenseEventStat }>
					size="small"
					rowKey="key"
					pagination={false}
					dataSource={EVENT_ROWS.map((row) => ({
						key: row.key,
						label: row.label,
						hint: row.hint,
						stat: (events7?.[row.key] ?? { count: 0, users: 0 }) as ExpenseEventStat,
					}))}
					columns={[
						{ title: '行为', dataIndex: 'label', width: 140 },
						{ title: '说明', dataIndex: 'hint' },
						{ title: '次数（7天）', dataIndex: ['stat', 'count'], width: 120 },
						{ title: '用户（7天）', dataIndex: ['stat', 'users'], width: 120 },
					]}
				/>
				<Typography.Text type="secondary" style={{ fontSize: 12 }}>
					埋点仅统计已登录用户；老版本客户端没有这些埋点，数字会从新版发布后开始累计。
				</Typography.Text>
			</Card>

			<Card title="分类分布（按笔数）" className="chart-card">
				<Table
					size="small"
					rowKey="category"
					pagination={false}
					dataSource={metrics?.categories ?? []}
					columns={[
						{ title: '分类', dataIndex: 'label', width: 140 },
						{ title: '笔数', dataIndex: 'count', width: 100 },
						{
							title: '占比',
							dataIndex: 'percent',
							render: (value: number) => (
								<Progress percent={value} size="small" strokeColor="#ff85c0" />
							),
						},
					]}
					locale={{ emptyText: '暂无记账数据' }}
				/>
			</Card>
		</div>
	);
}