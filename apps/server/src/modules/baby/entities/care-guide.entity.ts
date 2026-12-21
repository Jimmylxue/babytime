import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('baby_care_guides')
export class CareGuide {
  @PrimaryColumn({ name: 'baby_id', type: 'varchar', length: 255 })
  babyId: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'int', default: 1 })
  version: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
