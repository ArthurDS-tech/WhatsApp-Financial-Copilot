const { supabase } = require('../config/supabase');

async function trackEvent({ userId = null, eventType, intent = null, metadata = {} }) {
  const { error } = await supabase.from('analytics_events').insert({
    user_id: userId,
    event_type: eventType,
    intent,
    metadata
  });

  if (error && process.env.NODE_ENV !== 'production') {
    console.error('Falha ao gravar analytics:', error.message);
  }
}

module.exports = { trackEvent };
