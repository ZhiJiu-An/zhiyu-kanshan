/**
 * 皮肤序号与标签的唯一来源。
 * 伙伴页衣橱、设置页与浮宠右键菜单都从这里取，避免各写一份。
 */
export interface PetSkin {
  name: string
  tag: string
  color: string
  desc: string
}

export const PET_SKINS: PetSkin[] = [
  { name: '星际漫游者', tag: '宇航员', color: '#e9eefb', desc: '把每一个为什么，送向更远的星空。' },
  { name: '森林来信', tag: '森林精灵', color: '#eaf1e1', desc: '在叶片与风里，发现世界的细节。' },
  { name: '未来信号', tag: '赛博科技', color: '#eee8fa', desc: '保持好奇，与未来打个招呼。' },
  { name: '星夜魔法师', tag: '魔法师', color: '#e8eafa', desc: '每一页知识，都藏着一点魔法。' },
  { name: '晚安故事', tag: '睡衣陪伴', color: '#edf0fa', desc: '不赶时间，陪你读完这一页。' },
  { name: '日常冒险家', tag: '日常运动', color: '#fff0dc', desc: '带上好奇心，普通一天也很精彩。' },
  { name: '灵感小厨', tag: '厨师', color: '#faf1db', desc: '把新知识，慢慢熬成生活的滋味。' },
  { name: '雨天散步', tag: '雨天漫步', color: '#fbf4d9', desc: '听雨，也听听世界的另一种声音。' }
]
