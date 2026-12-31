/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { TFunction } from 'i18next'

import type { NotificationSite } from '@/components/notifications/notification-feed'

export function notificationTemplate(site: NotificationSite, t: TFunction) {
  return `<article>
  <button type="button" data-notification-action="close"
    aria-label="${t('Close')}">×</button>
  <div class="site">${site === 'guardian' ? 'Guardian' : t('Main site')}</div>
  <h1 data-notification-title>${t('Service update')}</h1>
  <p>${t('Write your message here. You can also insert images and links.')}</p>
  <button type="button" data-notification-action="read">${t('Mark as read')}</button>
</article>

<style>
  body {
    margin: 0;
    padding: clamp(22px, 6vw, 36px);
    background: #fffcf7;
    color: #292521;
    font: 15px/1.75 system-ui, sans-serif;
  }
  .site {
    padding-right: 36px;
    color: #aa4825;
    font-weight: 600;
  }
  h1 { font-size: 24px; line-height: 1.4; margin: 20px 0 10px; }
  p { margin: 0 0 18px; color: #61594f; }
  img { display: block; max-width: 100%; height: auto; }
  a { color: #aa4825; }
  button { cursor: pointer; font: inherit; border: 0; }
  button:focus-visible { outline: 2px solid #aa4825; outline-offset: 3px; }
  [data-notification-action="close"] {
    position: fixed;
    top: 12px;
    right: 12px;
    width: 36px;
    height: 36px;
    background: #fffcf7;
    color: #61594f;
    font: 24px/1 system-ui;
    border-radius: 50%;
  }
  [data-notification-action="read"] {
    display: block;
    margin: 26px 0 0 auto;
    padding: 7px 18px;
    border-radius: 8px;
    background: #292521;
    color: white;
    font-size: 14px;
  }
  button:hover { opacity: .8; }
</style>`
}
