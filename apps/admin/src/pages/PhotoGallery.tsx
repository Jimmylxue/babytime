import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Empty, Image, Input, Pagination, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Link, useNavigate } from 'react-router-dom';
import { apiGet } from '../api/client';
import type { AdminGalleryListResult, AdminGalleryPhoto } from '../types';

const PAGE_SIZE = 48;

export default function PhotoGallery() {
	const navigate = useNavigate();
	const [photos, setPhotos] = useState<AdminGalleryPhoto[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [keyword, setKeyword] = useState('');
	const [loading, setLoading] = useState(false);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const data = await apiGet<AdminGalleryListResult>('/stats/photos', {
				page,
				pageSize: PAGE_SIZE,
				keyword: keyword || undefined,
			});
			setPhotos(data.list);
			setTotal(data.total);
		} finally {
			setLoading(false);
		}
	}, [page, keyword]);

	useEffect(() => {
		load();
	}, [load]);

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
				title="照片库"
				extra={
					<Input.Search
						allowClear
						placeholder="搜索宝宝或家长昵称"
						style={{ width: 240 }}
						onSearch={(value) => {
							setPage(1);
							setKeyword(value.trim());
						}}
					/>
				}
				loading={loading && photos.length === 0}
			>
				<Typography.Text type="secondary" style={{ fontSize: 12 }}>
					全库照片浏览与按宝宝排障查看同一隐私分级：每次翻页已记录审计日志，照片内容不写入日志。
				</Typography.Text>
				{photos.length === 0 ? (
					<Empty style={{ marginTop: 32 }} description="暂无照片" />
				) : (
					<>
						<Image.PreviewGroup>
							<div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
								{photos.map((photo) => (
									<div key={photo.id} style={{ width: 132 }}>
										<Image
											src={photo.thumbnail || photo.url}
											preview={{ src: photo.url }}
											width={132}
											height={132}
											style={{ objectFit: 'cover', borderRadius: 6 }}
										/>
										<div
											style={{
												marginTop: 6,
												fontSize: 12,
												lineHeight: '18px',
												textAlign: 'center',
												overflow: 'hidden',
												textOverflow: 'ellipsis',
												whiteSpace: 'nowrap',
											}}
										>
											<Link to={`/babies/${photo.babyId}`}>{photo.babyName || '未命名'}</Link>
											<div style={{ color: '#999' }}>
												{photo.parentNickname ? `${photo.parentNickname} · ` : ''}
												{photo.photoDate ? dayjs(photo.photoDate).format('YYYY-MM-DD') : '-'}
											</div>
										</div>
									</div>
								))}
							</div>
						</Image.PreviewGroup>
						<div style={{ marginTop: 16, textAlign: 'right' }}>
							<Pagination
								current={page}
								pageSize={PAGE_SIZE}
								total={total}
								showSizeChanger={false}
								showTotal={(value) => `共 ${value} 张照片`}
								onChange={(nextPage) => setPage(nextPage)}
							/>
						</div>
					</>
				)}
			</Card>
		</div>
	);
}
