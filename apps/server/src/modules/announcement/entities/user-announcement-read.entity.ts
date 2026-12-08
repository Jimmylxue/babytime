import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('user_announcement_reads')
@Index('uk_user_announcement', ['userId', 'announcementId'], { unique: true })
export class UserAnnouncementRead {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', length: 64 })
  userId: string;

  @Column({ name: 'announcement_id', length: 64 })
  announcementId: string;

  @Column({ name: 'read_at', type: 'datetime', default: () => 'CURRENT_TIMESTAMP' })
  readAt: Date;
}
