const { div, h2, p, section, button, form, textarea, span, input, br, img } = require("../server/node_modules/hyperaxe");
const agent = require('../AI/identity');
const moment = require("../server/node_modules/moment");
const { template, i18n, userLinkLabel } = require('./main_views');
const config = require('../server/ssb_config');
const { renderStyledText } = require('../backend/renderStyledText');

const statusBanner = (status) => {
  if (!status) return null;
  if (status.installed === false || /model_missing/.test(String(status.error || ''))) {
    return div({ class: 'ai-status ai-status-missing' }, i18n.aiStatusMissingModel);
  }
  if (status.error && !/model_missing/.test(String(status.error))) {
    return div({ class: 'ai-status ai-status-loading' }, `${i18n.aiServerError} (${status.error})`);
  }
  return null;
};

const renderAnswerText = (text) => {
  const lines = String(text || '').trim().split('\n').map(l => l.trim());
  return lines.flatMap((line, i) => (i > 0 ? [br()] : []).concat(line ? renderStyledText(line) : []));
};

const myNick = () => { try { return userLinkLabel(config.keys.id); } catch (_) { return '@me'; } };

const voteCounts = (up, down) => [
  span({ class: 'votes-count' }, `▲ ${up}`),
  span({ class: 'votes-count votes-count-negative' }, `▼ ${down}`)
];

const ratingRow = (entry) => {
  if (entry.source === 'model') {
    if (entry.trainStatus === 'approved') return div({ class: 'ai-rating ai-rating-done' }, ...voteCounts(1, 0), span({ class: 'ai-rating-label' }, i18n.aiVotedGood));
    if (entry.trainStatus === 'rejected') return div({ class: 'ai-rating ai-rating-done' }, ...voteCounts(0, 1), span({ class: 'ai-rating-label' }, i18n.aiVotedBad));
    if (entry.trainStatus !== 'pending') return null;
    return div({ class: 'ai-rating' },
      form({ method: 'POST', action: '/ai/approve', class: 'forum-votes' },
        input({ type: 'hidden', name: 'ts', value: String(entry.timestamp) }),
        button({ type: 'submit', class: 'forum-vote forum-vote-up', title: i18n.aiApproveGood }, '▲ 0')
      ),
      form({ method: 'POST', action: '/ai/reject', class: 'forum-votes' },
        input({ type: 'hidden', name: 'ts', value: String(entry.timestamp) }),
        button({ type: 'submit', class: 'forum-vote forum-vote-down', title: i18n.aiApproveBad }, '▼ 0')
      )
    );
  }
  if (entry.source !== 'network' || !entry.exchange) return null;
  const up = Number(entry.approvers) || 0;
  const down = Number(entry.objectors) || 0;
  if (entry.voted) return div({ class: 'ai-rating ai-rating-done' }, ...voteCounts(up, down), span({ class: 'ai-rating-label' }, entry.voted === 'no' ? i18n.aiVotedBad : i18n.aiVotedGood));
  return form({ method: 'POST', action: '/ai/exchange/vote', class: 'forum-votes ai-rating' },
    input({ type: 'hidden', name: 'target', value: String(entry.exchange) }),
    input({ type: 'hidden', name: 'ts', value: String(entry.timestamp) }),
    input({ type: 'hidden', name: 'returnTo', value: '/ai' }),
    button({ type: 'submit', name: 'helpful', value: 'yes', class: 'forum-vote forum-vote-up', title: i18n.aiApproveGood }, `▲ ${up}`),
    button({ type: 'submit', name: 'helpful', value: 'no', class: 'forum-vote forum-vote-down', title: i18n.aiApproveBad }, `▼ ${down}`)
  );
};

const SPLIT_MARKER = '<span id="oasis-ai-split"></span>';

const stateChip = (kind) => span({ class: `pm-exposition-chip ai-chip ai-chip-${kind}` },
  span({ class: 'pm-exposition-icon' }, kind === 'thinking' ? '⏳' : '🤖'),
  span({ class: 'pm-exposition-text' }, kind === 'thinking' ? i18n.aiThinking : i18n.aiWaiting)
);


const renderEntry = (entry, { split = false } = {}) => {
  const time = entry.timestamp ? moment(entry.timestamp).format("YYYY/MM/DD HH:mm") : '';
  const thinking = entry.trainStatus === 'thinking';
  return [
    div({ class: 'chat-bubble-row ai-row' },
      div({ class: 'chat-message ai-bubble-user' },
        span({ class: 'chat-bubble-sender' }, myNick()),
        div({ class: 'chat-message-text' }, ...renderStyledText(String(entry.question || ''))),
        span({ class: 'chat-bubble-time' }, time)
      )
    ),
    thinking ? stateChip('thinking') : null,
    split ? span({ id: 'oasis-ai-split' }) : null,
    thinking ? null : div({ class: 'chat-bubble-row chat-bubble-row-self ai-row' },
      div({ class: `chat-message chat-message-self ai-bubble-42 ai-bubble-${entry.source || 'model'}` },
        span({ class: 'chat-bubble-sender chat-bubble-sender-owner ai-says-who', title: agent.id }, img({ src: agent.avatar, alt: '', class: 'ai-says-avatar' }), agent.name),
        div({ class: 'chat-message-text' }, ...renderAnswerText(entry.answer)),
        span({ class: 'chat-bubble-time' }, time),
        ratingRow(entry)
      )
    )
  ];
};

exports.aiView = (history = [], userPrompt = '', { status = null, split = false } = {}) => {
  const ordered = [...history].reverse();
  const thinking = ordered.length ? ordered[ordered.length - 1].trainStatus === 'thinking' : false;
  return template(
    i18n.aiTitle,
    section(
      div({ class: "tags-header module-header-line" },
        h2(i18n.aiTitle),
        p(i18n.aiDescription)
      ),
      statusBanner(status),
      div({ class: 'chat-workspace ai-workspace' },
        ordered.length ? div({ class: 'chat-messages-list ai-messages-list' }, ...ordered.flatMap((e, i) => renderEntry(e, { split: split && i === ordered.length - 1 }))) : null,
        thinking ? null : div({ class: 'chat-message-form ai-message-form' },
          form({ id: 'ai-prompt-form', method: 'POST', action: '/ai', class: 'ai-prompt-form' },
            textarea({ name: 'input', rows: 3, placeholder: i18n.aiInputPlaceholder, required: true })
          ),
          div({ class: 'ai-submit-row' },
            stateChip('waiting'),
            button({ type: 'submit', form: 'ai-prompt-form' }, i18n.aiSubmitButton),
            ordered.length ? form({ method: 'POST', action: '/ai/clear', class: 'ai-clear-form' },
              button({ type: 'submit', class: 'ai-clear-btn' }, i18n.aiClearHistory)
            ) : null
          )
        )
      )
    )
  );
};

exports.SPLIT_MARKER = SPLIT_MARKER;
