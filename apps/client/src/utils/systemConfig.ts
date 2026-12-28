import { systemApi, SystemClientConfig } from './request';

const DEFAULT_CONFIG: SystemClientConfig = {
	momentOriginalUpload: false,
	// 配置接口失败时按审核安全默认值处理：禁止发布、禁止互动、隐藏育娃圈
	momentPublishEnabled: false,
	momentInteractionEnabled: false,
	communityEnabled: false,
	// 养娃账本默认关：与瞬间/育娃圈同一套「配置接口失败按关处理」的安全降级
	expenseEnabled: false,
	// 配图入口默认隐藏、分享面板默认禁用（改仅保存）—— 真实配置里为开的值会覆盖这里的默认
	recordImageUploadEnabled: false,
	shareEnabled: false,
	familyInviteEnabled: false,
	// 公共需求征集含公开用户内容，配置失败时按关闭处理
	featureRequestEnabled: false,
	// 提审模式默认按开处理：配置接口失败/弱网时宁可少展示，也不能漏出 UGC/分享入口
	// （真实配置里 reviewMode=false 会覆盖这里的默认）
	reviewMode: true,
};

let cached: { at: number; data: SystemClientConfig } | null = null;
let inflight: Promise<SystemClientConfig> | null = null;

/**
 * 公开配置统一走这里：60 秒内存缓存，失败时返回安全默认值。
 * 发布页/首页/发现页都会读，避免每次进页面都打一次配置接口。
 */
export async function getSystemConfig(force = false): Promise<SystemClientConfig> {
	if (!force && cached && Date.now() - cached.at < 60_000) {
		return cached.data;
	}
	if (inflight) return inflight;

	inflight = systemApi
		.getConfig()
		.then((res) => {
			const data = { ...DEFAULT_CONFIG, ...(res.data || {}) };
			data.familyInviteEnabled = data.reviewMode === false && data.familyInviteEnabled === true;
			// 兼容尚未将公共需求征集纳入总开关的服务端。
			if (data.reviewMode) {
				data.featureRequestEnabled = false;
				data.shareEnabled = false;
			}
			cached = { at: Date.now(), data };
			return data;
		})
		.catch(() => {
			cached = null;
			return DEFAULT_CONFIG;
		})
		.finally(() => {
			inflight = null;
		});
	return inflight;
}
