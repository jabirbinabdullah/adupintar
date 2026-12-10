import * as Sentry from '@sentry/nextjs'
import { sentryDataCollection } from './lib/sentryDataCollection'

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 1.0,
  dataCollection: sentryDataCollection,
  debug: false,
  enabled: process.env.NODE_ENV === 'production',
})
