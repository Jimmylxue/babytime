import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('baby_care_items')
@Index('idx_care_items_baby', ['babyId'])
export class CareItem {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'baby_id', length: 255 }) babyId: string;
  @Column({ length: 16 }) kind: string;
  @Column({ length: 100 }) title: string;
  @Column({ default: false }) done: boolean;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
