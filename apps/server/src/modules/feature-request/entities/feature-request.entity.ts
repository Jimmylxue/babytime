import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type FeatureRequestStatus =
  | 'evaluating'
  | 'planned'
  | 'in_progress'
  | 'shipped'
  | 'not_planned'
  | 'hidden';

@Entity('feature_requests')
@Index('idx_feature_requests_status_created', ['status', 'createdAt'])
@Index('idx_feature_requests_author', ['authorUserId'])
export class FeatureRequest {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'author_user_id', length: 36 }) authorUserId: string;
  @Column({ length: 16 }) category: string;
  @Column({ length: 60 }) title: string;
  @Column({ type: 'text' }) content: string;
  @Column({ type: 'varchar', length: 20, default: 'evaluating' })
  status: FeatureRequestStatus;
  @Column({ name: 'official_reply', type: 'text', nullable: true })
  officialReply: string | null;
  @Column({ name: 'reply_updated_at', type: 'datetime', precision: 6, nullable: true })
  replyUpdatedAt: Date | null;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
