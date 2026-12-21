import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('feature_request_votes')
@Index('uk_feature_request_votes_request_user', ['requestId', 'userId'], {
  unique: true,
})
@Index('idx_feature_request_votes_user', ['userId'])
export class FeatureRequestVote {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'request_id', length: 36 }) requestId: string;
  @Column({ name: 'user_id', length: 36 }) userId: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
