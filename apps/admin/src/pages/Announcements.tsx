import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Modal, Popconfirm, Space, Switch, Table, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { apiGet, apiPost, apiPut } from '../api/client';
import type { Announcement, AnnouncementPayload } from '../types';

interface FormValues {
	title: string;
	content: string;
	isActive: boolean;
	forcePopup: boolean;
}

export default function Announcements() {
	const [list, setList] = useState<Announcement[]>([]);
	const [loading, setLoading] = useState(false);
	const [modalOpen, setModalOpen] = useState(false);
	const [editing, setEditing] = useState<Announcement>();
	const [submitting, setSubmitting] = useState(false);
	const [form] = Form.useForm<FormValues>();

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await apiGet<Announcement[]>('/announcements');
			setList(data);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	const openCreate = () => {
		setEditing(undefined);
		form.setFieldsValue({ title: '', content: '', isActive: true, forcePopup: true });
		setModalOpen(true);
	};

	const openEdit = (record: Announcement) => {
		setEditing(record);
		form.setFieldsValue({
			title: record.title,
			content: record.content,
			isActive: record.isActive,
			forcePopup: record.forcePopup ?? true,
		});
		setModalOpen(true);
	};

	const handleSubmit = async (values: FormValues) => {
		setSubmitting(true);
		try {
			const payload: AnnouncementPayload = {
				title: values.title,
				content: values.content,
				isActive: values.isActive,
				forcePopup: values.forcePopup,
			};
			if (editing) {
				await apiPut(`/announcements/${editing.id}`, payload);
				message.success('公告已更新');
			} else {
				await apiPost('/announcements', payload);
				message.success('公告已发布');
			}
			setModalOpen(false);
			load();
		} catch (e: any) {
			message.error(e.message || '保存失败');
		} finally {
			setSubmitting(false);
		}
	};

	const toggleActive = async (record: Announcement, isActive: boolean) => {
		try {
			await apiPut(`/announcements/${record.id}`, { isActive });
			load();
		} catch (e: any) {
			message.error(e.message || '操作失败');
		}
	};

	// 开启强提醒会互斥替换其它公告（服务端自动关闭），保存后刷新列表同步显示
	const toggleForcePopup = async (record: Announcement, forcePopup: boolean) => {
		try {
			await apiPut(`/announcements/${record.id}`, { forcePopup });
			load();
		} catch (e: any) {
			message.error(e.message || '操作失败');
		}
	};

	const columns = [
		{ title: '公告 ID', dataIndex: 'id', width: 260, ellipsis: true },
		{ title: '标题', dataIndex: 'title', width: 220, ellipsis: true },
		{
			title: '是否启用',
			dataIndex: 'isActive',
			width: 100,
			render: (_: boolean, record: Announcement) => (
				<Switch checked={record.isActive} onChange={(checked) => toggleActive(record, checked)} />
			),
		},
		{
			title: '弹窗强提醒',
			dataIndex: 'forcePopup',
			width: 110,
			render: (_: boolean, record: Announcement) => (
				<Switch
					checked={record.forcePopup}
					onChange={(checked) => toggleForcePopup(record, checked)}
				/>
			),
		},
		{
			title: '发布时间',
			dataIndex: 'publishedAt',
			width: 170,
			render: (value: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '-'),
		},
		{
			title: '操作',
			key: 'actions',
			width: 100,
			render: (_: unknown, record: Announcement) => (
				<Popconfirm
					title="编辑内容不会让已读用户重新收到提示，如需全量重新触达，请新建公告。确定要编辑吗？"
					okText="编辑"
					cancelText="取消"
					onConfirm={() => openEdit(record)}
				>
					<Button type="link" size="small">
						编辑
					</Button>
				</Popconfirm>
			),
		},
	];

	return (
		<Card
			title="公告管理"
			extra={
				<Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
					新建公告
				</Button>
			}
		>
			<Alert
				style={{ marginBottom: 16 }}
				type="info"
				showIcon
				message="弹窗强提醒全局只有一条：开启某条的强提醒会自动替换其它公告的强提醒。强提醒公告会在首页向用户弹窗一次（每个用户只弹一次），关闭强提醒的只进消息中心列表。已读状态由服务端按用户记录。"
			/>
			<Table rowKey="id" columns={columns} dataSource={list} loading={loading} pagination={false} />

			<Modal
				title={editing ? '编辑公告' : '新建公告'}
				open={modalOpen}
				onCancel={() => setModalOpen(false)}
				onOk={() => form.submit()}
				confirmLoading={submitting}
				okText={editing ? '保存' : '发布'}
				cancelText="取消"
				destroyOnClose
			>
				<Form form={form} layout="vertical" onFinish={handleSubmit}>
					<Form.Item name="title" label="标题" rules={[{ required: true, message: '请输入标题' }, { max: 40, message: '标题不能超过 40 字' }]}>
						<Input placeholder="公告标题" maxLength={40} showCount />
					</Form.Item>
					<Form.Item name="content" label="内容" rules={[{ required: true, message: '请输入内容' }]}>
						<Input.TextArea placeholder="公告正文" rows={6} maxLength={5000} showCount />
					</Form.Item>
					<Form.Item name="isActive" label="立即启用" valuePropName="checked" initialValue={true}>
						<Switch />
					</Form.Item>
					<Form.Item
						name="forcePopup"
						label="弹窗强提醒（全局仅一条，开启会自动替换其它公告的强提醒；关闭则只进消息列表）"
						valuePropName="checked"
						initialValue={true}
					>
						<Switch />
					</Form.Item>
				</Form>
			</Modal>
		</Card>
	);
}
