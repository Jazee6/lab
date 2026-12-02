import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'cursors',
  kind: 'experiment',
  private: false,
  unlisted: false,
  title: { en: 'Cursors', zh: '共享光标' },
  summary: {
    en: 'See everyone’s cursor live over Media over QUIC, end-to-end encrypted.',
    zh: '通过 Media over QUIC 实时看到每个人的光标，端到端加密。',
  },
  createdAt: '2026-12-02',
})
