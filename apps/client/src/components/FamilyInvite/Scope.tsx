import { View, Text } from '@tarojs/components'
import './scope.scss'

// 发出邀请与确认加入共用同一份说明，避免两端对共享范围的承诺不一致。
export default function FamilyScope({ readOnly = false }: { readOnly?: boolean }) {
	return (
		<View className="family-scope">
			<View className="family-scope-row">
				<Text className="family-scope-title">能看到什么</Text>
				<Text>这位宝宝的档案、全部历史和后续记录（含喂养、睡眠、排便、用药、疫苗及配图）、统计、相册、里程碑、照护说明和家庭待办。家庭成员可互见头像、昵称和称谓。</Text>
			</View>
			<View className="family-scope-row">
				<Text className="family-scope-title">{readOnly ? '记录权限 · 只读' : '记录权限 · 可记录'}</Text>
				<Text>{readOnly ? '不能增删改记录和照片。' : '可增删改记录和照片，改为只读后不可更改。'}成员不能删除档案或管理家人。包括只读成员在内，家人都能编辑宝宝资料，账本开放时也能查看和修改收支与预算。</Text>
			</View>
			<View className="family-scope-row">
				<Text className="family-scope-title">退出与撤销</Text>
				<Text>到「我的 → 家庭成员」，成员可点「退出家庭」，创建者可点成员改为只读或移除。退出或移除后不能再访问，已写入的记录会保留。</Text>
			</View>
		</View>
	)
}
