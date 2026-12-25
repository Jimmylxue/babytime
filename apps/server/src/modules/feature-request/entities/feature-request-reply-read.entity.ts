import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('feature_request_reply_reads')
@Index('idx_reply_reads_request', ['requestId'])
export class FeatureRequestReplyRead {
  @PrimaryColumn({ name: 'user_id', length: 36 }) userId: string;
  @PrimaryColumn({ name: 'request_id', length: 36 }) requestId: string;
  @Column({ name: 'reply_updated_at', type: 'datetime', precision: 6 })
  replyUpdatedAt: Date;
}
