import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/entries/*/schema.ts',
  out: './drizzle',
})
