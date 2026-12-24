<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import type { IconName } from '@/components/icons'
import NavBar from '@/components/NavBar.vue'
import { goBack } from '@/router'

/** Everything a user needs to know, readable offline. */
const TOPICS: { icon: IconName; title: string; steps?: string[]; notes: string[] }[] = [
  {
    icon: 'phone',
    title: '安装到 iPhone 主屏幕',
    steps: [
      '用 Safari 打开蕾丝手账的网址。',
      '点浏览器工具栏里的分享按钮。有些版本需要先点“更多”。',
      '选择“添加到主屏幕”，如果看到“作为网页 App 打开”，请保持开启，再点“添加”。',
      '以后都从主屏幕的图标打开。',
    ],
    notes: [
      '主屏幕版本和 Safari 里的账本可能各存一份、互不相通，请安装之后再开始记录。',
      '如果已经在 Safari 里记了内容，请先做一份完整备份，再到主屏幕版本里恢复。',
    ],
  },
  {
    icon: 'box',
    title: '离线使用',
    notes: [
      '联网打开过一次之后，应用会存到设备上。没有网络时也能查看、编辑、记录付款、看照片、备份和恢复。',
      '可以在“设置”的“这台设备”里确认离线使用是否已就绪。',
      '发送邮件本身需要网络，生成备份不需要。',
    ],
  },
  {
    icon: 'repeat',
    title: '店家和再贩信息',
    notes: [
      '店家名称、店家链接和再贩计划都在“更多资料”里，可以不填，也可以随时修改。',
      '店家链接可以直接粘贴淘宝的分享内容，应用会自动取出网址，不会联网查询店铺。',
      '在详情页点店家链接，会打开淘宝或浏览器，这一步需要网络。',
      '再贩计划只作记录，不会影响付款、金额和截止日。心愿单可以按它筛选。',
    ],
  },
  {
    icon: 'mail',
    title: '把备份发到自己的邮箱',
    steps: [
      '打开备份中心，生成轻量备份或完整备份。',
      '核对记录数量、照片和文件大小。',
      '点“分享到邮件”，选择“邮件”，粘贴自己的地址并发送。',
      '收到邮件后，回到备份中心点“我已确认收到或保存”。',
    ],
    notes: [
      '轻量备份不含照片，适合经常发送。完整备份包含照片，适合换手机前使用。',
      '各家邮箱对附件大小的限制不同。文件太大时，请先保存到“文件”，再另外发送一份轻量备份。',
      '备份文件没有加密，请只发给自己。',
    ],
  },
  {
    icon: 'restore',
    title: '在新设备上恢复',
    steps: [
      '在新设备上先把蕾丝手账添加到主屏幕，并从图标打开。',
      '在“邮件”里长按备份附件，选择“存储到文件”。',
      '在蕾丝手账里点“从备份恢复”，选择刚才的文件。',
      '核对备份时间、记录数量和金额，再确认恢复。',
    ],
    notes: ['恢复会用备份里的内容整体替换当前账本。取消或出错时，当前账本不会改变。', '重复恢复同一份备份，不会让付款记录变成两份。'],
  },
  {
    icon: 'coin',
    title: '金额是怎么算的',
    notes: [
      '计划总价是商品总价加上“随尾款支付”的费用。',
      '应付尾款是计划总价减去约定的定金。实际付了多少，不会改变约定的尾款。',
      '“单独支付”的费用另外记账，“报价已含”的费用只作说明，不会重复相加。',
      '全部待付是还没付清的定金、尾款和单独支付费用之和。',
      '价格或定金还不知道时，会显示“待确认”，不会当作 0。',
      '不同币种始终分开统计。',
    ],
  },
  {
    icon: 'clock',
    title: '截止日和提醒',
    notes: [
      '截止日当天结束前都不算逾期，以卖家所在时区的日期为准。',
      '剩余 7 天以内显示“即将到期”，过了截止日的第二天开始显示“已逾期”。',
      '应用关闭时不会推送通知。需要提醒时，可以导出截止日到系统日历。',
      '日历里的日程是导出时的快照。付款或改期后，请重新导出或手动删除。',
    ],
  },
  {
    icon: 'share',
    title: '更新应用',
    notes: [
      '有新版本时，首页会出现提示，点“更新”就会切换。完全关闭应用再打开，也会换成新版本。',
      '更新只替换应用本身，不会改动账本。点“更新”时如果有没保存的内容，会先询问你。',
    ],
  },
]
</script>

<template>
  <div class="page">
    <NavBar title="使用说明" back="返回" @back="goBack('/settings')" />
    <div class="stack topics">
      <details v-for="(topic, index) in TOPICS" :key="topic.title" class="card topic" :open="index === 0">
        <summary>
          <AppIcon :name="topic.icon" :size="22" class="topic__icon" />
          <span>{{ topic.title }}</span>
          <AppIcon name="chevronDown" :size="20" class="topic__chevron" />
        </summary>
        <div class="topic__body">
          <ol v-if="topic.steps">
            <li v-for="step in topic.steps" :key="step">{{ step }}</li>
          </ol>
          <p v-for="note in topic.notes" :key="note">{{ note }}</p>
        </div>
      </details>
    </div>
  </div>
</template>

<style scoped>
.topics {
  margin-top: 8px;
}

.topic summary {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 54px;
  padding: 8px 16px;
  font-weight: 600;
  list-style: none;
  cursor: pointer;
}

.topic summary::-webkit-details-marker {
  display: none;
}

.topic summary:focus-visible {
  outline-offset: -3px;
  border-radius: var(--radius-card);
}

.topic__icon {
  color: var(--accent-text);
}

.topic__chevron {
  margin-left: auto;
  color: var(--text-3);
  transition: transform 220ms var(--ease);
}

.topic[open] .topic__chevron {
  transform: rotate(180deg);
}

.topic__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 9px;
  padding: 2px 16px 18px;
  font-size: var(--fs-sub);
  line-height: 1.6;
}

.topic__body ol {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  padding-left: 1.4em;
  list-style: decimal;
}

.topic__body li::marker {
  color: var(--accent-text);
  font-weight: 650;
}

.topic__body p {
  color: var(--text-2);
}
</style>
