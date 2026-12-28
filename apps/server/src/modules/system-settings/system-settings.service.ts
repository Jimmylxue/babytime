import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SystemSetting } from './entities/system-setting.entity';

type SettingType = 'boolean';

interface SettingDefinition {
  key: string;
  group: string;
  label: string;
  description: string;
  type: SettingType;
  defaultValue: boolean;
  /** 向小程序公开时的字段名；不填表示仅后台可见 */
  publicKey?: string;
}

const GROUP_LABELS: Record<string, string> = {
  moment: '瞬间',
  community: '育娃圈',
  expense: '养娃账本',
  record: '记录',
  share: '分享',
  app: '提审合规',
  featureRequest: '需求征集',
};

/**
 * 一键提审模式强制关闭的开关：这些是审核以「社交-笔记（UGC 记录、分享）」为由
 * 点名的 UGC 面上。开启 app.reviewMode 后，这里列出的开关一律按关处理
 * （无论它们自身设置为什么值），过审后关闭提审模式即按原值恢复。
 */
const REVIEW_GATED_KEYS = new Set([
  'featureRequest.enabled',
  'moment.publishEnabled',
  'moment.interactionEnabled',
  'community.enabled',
  'expense.enabled',
  'record.imageUploadEnabled',
  'share.enabled',
  'family.inviteEnabled',
]);

// 新增设置项只需在这里加一条；后台页会按 group 自动分组渲染。
const SETTING_DEFINITIONS: SettingDefinition[] = [
  {
    key: 'featureRequest.enabled',
    group: 'featureRequest',
    label: '开启公共需求征集',
    description: '开启后，所有访客可浏览已公开的需求；登录用户可提交、附议。标题、正文、昵称和头像公开展示。默认开启，一键提审模式开启时强制关闭。',
    type: 'boolean',
    defaultValue: true,
    publicKey: 'featureRequestEnabled',
  },
  {
    key: 'moment.originalUploadEnabled',
    group: 'moment',
    label: '允许上传原图',
    description:
      '关闭后，发布瞬间时只上传压缩图，减少上传流量和存储占用；打开后用户可选择「原图」。仅影响新版本小程序，旧版本不受此开关控制。',
    type: 'boolean',
    defaultValue: false,
    publicKey: 'momentOriginalUpload',
  },
  {
    key: 'moment.publishEnabled',
    group: 'moment',
    label: '允许发布瞬间',
    description:
      '关闭后，小程序隐藏「发布瞬间」入口和发布按钮，服务端拒绝新建瞬间；已有瞬间仍可查看。个人主体提审期间如审核仍以发布页为由驳回，可关闭后再提审。',
    type: 'boolean',
    defaultValue: true,
    publicKey: 'momentPublishEnabled',
  },
  {
    key: 'moment.interactionEnabled',
    group: 'moment',
    label: '允许家庭互动（点赞 / 评论）',
    description:
      '关闭后，家庭时光流不显示点赞、评论入口，服务端拒绝新的点赞和评论；已有互动数据保留。个人主体提审期间建议关闭，主体升级并添加「社交-笔记」类目前不要打开。',
    type: 'boolean',
    defaultValue: false,
    publicKey: 'momentInteractionEnabled',
  },
  {
    key: 'community.enabled',
    group: 'community',
    label: '开启育娃圈',
    description:
      '开启后，宝宝创建者可以把瞬间公开到育娃圈，所有登录用户可见并可点赞、评论；关闭后小程序隐藏育娃圈入口和公开开关，已有公开内容不再展示但会保留。',
    type: 'boolean',
    defaultValue: false,
    publicKey: 'communityEnabled',
  },
  {
    key: 'expense.enabled',
    group: 'expense',
    label: '开启养娃账本',
    description:
      '关闭后，小程序隐藏「我的」页和发现页的养娃账本入口，账本页自动返回首页，服务端拒绝所有账本接口（记账/汇总/预算/导出）；已有账本数据保留不删除。纯个人数据工具、无公开内容，一般保持开启即可。',
    type: 'boolean',
    defaultValue: true,
    publicKey: 'expenseEnabled',
  },
  {
    key: 'record.imageUploadEnabled',
    group: 'record',
    label: '允许记录配图',
    description:
      '关闭后，记录页隐藏「配图」入口，服务端拒绝携带配图的新增/编辑；已有配图保留、尿布专用单图（diaperImage）不受此开关控制。2026-11-22 提审被以「社交-笔记（UGC 图片）」为由驳回，关闭后可再提审。',
    type: 'boolean',
    defaultValue: true,
    publicKey: 'recordImageUploadEnabled',
  },
  {
    key: 'family.inviteEnabled',
    group: 'share',
    label: '允许家庭邀请与加入',
    description: '默认关闭，待主体资质和功能范围确认后再开启。控制邀请码生成、查看与加入，微信邀请卡还需开启内容分享面板。提审模式强制关闭。关闭不解除已有成员关系，仍可管理权限和退出。',
    type: 'boolean',
    defaultValue: false,
    publicKey: 'familyInviteEnabled',
  },
  {
    key: 'share.enabled',
    group: 'share',
    label: '允许内容分享面板',
    description:
      '关闭后，所有海报/图表/日报/周报/纪念册/里程碑的「分享给好友、朋友圈」面板不再弹出，统一改为仅保存到相册（导出能力保留）；家庭邀请卡分享按钮、首页「交接给家人」入口隐藏。2026-11-22 提审被以「UGC 记录、分享」为由驳回，关闭后可再提审。',
    type: 'boolean',
    defaultValue: true,
    publicKey: 'shareEnabled',
  },
  {
    key: 'app.reviewMode',
    group: 'app',
    label: '一键提审模式',
    description:
      '总闸：开启后无视上方开关状态，强制关闭公开分享、家庭互动、育娃圈、内容分享面板、家庭邀请与公开宣传入口，并关闭成长里程碑、照护说明、家庭待办（入口隐藏、直达页面回首页、服务端接口拒绝或返回空）。用户自己的家庭照片、成长相册和成长瞬间仍按原有家庭权限正常返回，登录用户仍可上传私有照片，生成的纪念册等仅保存到相册。公共需求征集、附议和需求回复提醒也一并关闭。不会改写上方开关的设置值——过审后关闭本开关，各功能按各自开关状态原样恢复。',
    type: 'boolean',
    defaultValue: false,
    publicKey: 'reviewMode',
  },
];

@Injectable()
export class SystemSettingsService {
  constructor(
    @InjectRepository(SystemSetting)
    private readonly settingsRepository: Repository<SystemSetting>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  private normalize(def: SettingDefinition, raw: unknown): boolean {
    if (raw === undefined) return def.defaultValue;
    return raw === true || raw === 'true';
  }

  // 给小程序用的公开配置：只返回明确标记了 publicKey 的项。
  // 一键提审模式开启时，被提审门控的开关一律强制按关下发（不改写库里的值）。
  async getClientConfig() {
    const rows = await this.settingsRepository.find();
    const config: Record<string, boolean> = {};
    const reviewMode = this.isReviewModeOn(rows);
    for (const def of SETTING_DEFINITIONS) {
      if (!def.publicKey) continue;
      const value = this.normalize(def, this.findRowValue(rows, def.key));
      config[def.publicKey] =
        reviewMode && REVIEW_GATED_KEYS.has(def.key) ? false : value;
    }
    return config;
  }

  /** 开关类配置的快捷读取：expense/record 等服务端闸门用；key 不存在或非布尔时按关处理 */
  async isEnabled(key: string): Promise<boolean> {
    const rows = await this.settingsRepository.find();
    if (this.isReviewModeOn(rows) && REVIEW_GATED_KEYS.has(key)) {
      return false;
    }
    const def = SETTING_DEFINITIONS.find((item) => item.key === key);
    if (!def || def.type !== 'boolean') return false;
    return this.normalize(def, this.findRowValue(rows, key));
  }

  private isReviewModeOn(
    rows: SystemSetting[],
  ): boolean {
    const def = SETTING_DEFINITIONS.find((item) => item.key === 'app.reviewMode');
    if (!def) return false;
    const row = rows.find((item) => item.key === 'app.reviewMode');
    return this.normalize(def, row?.value);
  }

  private findRowValue(rows: SystemSetting[], key: string): unknown {
    return rows.find((item) => item.key === key)?.value;
  }

  async getAdminSettings() {
    const rows = await this.settingsRepository.find();
    const rowsByKey = new Map(rows.map((row) => [row.key, row]));

    const groups: Array<{
      key: string;
      label: string;
      settings: Array<{
        key: string;
        label: string;
        description: string;
        type: SettingType;
        value: boolean;
        updatedAt: Date | null;
        updatedBy: string | null;
      }>;
    }> = [];

    for (const def of SETTING_DEFINITIONS) {
      let group = groups.find((item) => item.key === def.group);
      if (!group) {
        group = {
          key: def.group,
          label: GROUP_LABELS[def.group] || def.group,
          settings: [],
        };
        groups.push(group);
      }
      const row = rowsByKey.get(def.key);
      group.settings.push({
        key: def.key,
        label: def.label,
        description: def.description,
        type: def.type,
        value: this.normalize(def, row?.value),
        updatedAt: row?.updatedAt || null,
        updatedBy: row?.updatedBy || null,
      });
    }

    return { groups };
  }

  async updateSettings(
    adminUsername: string,
    clientIp: string | null,
    changes: Record<string, unknown>,
  ) {
    const definitions = new Map(SETTING_DEFINITIONS.map((def) => [def.key, def]));
    const entries = Object.entries(changes || {});

    // 先整体校验，避免部分写入后才发现某个 key 不合法
    for (const [key, value] of entries) {
      const def = definitions.get(key);
      if (!def) throw new BadRequestException(`未知配置项：${key}`);
      if (def.type === 'boolean' && typeof value !== 'boolean') {
        throw new BadRequestException(`配置项「${def.label}」需要布尔值`);
      }
    }

    if (entries.length === 0) return this.getAdminSettings();

    const rows = await this.settingsRepository.find();
    const current = new Map(rows.map((row) => [row.key, row.value]));
    const changed: Record<string, boolean> = {};
    for (const [key, value] of entries) {
      const def = definitions.get(key)!;
      if (this.normalize(def, current.get(key)) !== value) {
        changed[key] = value as boolean;
      }
    }

    if (Object.keys(changed).length === 0) return this.getAdminSettings();

    await this.dataSource.transaction(async (manager) => {
      await manager.upsert(
        SystemSetting,
        Object.entries(changed).map(([key, value]) => ({
          key,
          value,
          updatedBy: adminUsername,
        })) as any,
        ['key'],
      );
      await manager.query(
        `INSERT INTO admin_audit_logs
          (id, admin_username, action, target_type, target_id, detail, client_ip, created_at)
         VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
        [
          adminUsername,
          'update_system_settings',
          'system',
          'system_settings',
          JSON.stringify({ changes: changed }),
          clientIp,
        ],
      );
    });

    return this.getAdminSettings();
  }
}
