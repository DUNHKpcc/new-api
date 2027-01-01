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
import { ExternalLink } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { GUARDIAN_LINKS } from '../guardian/constants'

export function TelegramGroup(props: { compact?: boolean }) {
  const { t } = useTranslation()

  return (
    <a
      href={GUARDIAN_LINKS.telegram}
      target='_blank'
      rel='noopener noreferrer'
      aria-label={t('Join Telegram group')}
      className={cn(
        'flex items-center gap-3 rounded-lg hover:underline focus-visible:ring-2 focus-visible:ring-current',
        props.compact
          ? 'g-rule flex-wrap justify-center border bg-[var(--g-paper-raised)] p-2 text-[var(--g-ink)]'
          : 'text-primary mx-auto mt-5 max-w-[280px] flex-col'
      )}
    >
      <QRCodeSVG
        value={GUARDIAN_LINKS.telegram}
        title={t('Telegram group QR code')}
        marginSize={4}
        size={280}
        className={cn(
          'h-auto rounded-sm bg-white',
          props.compact ? 'w-32' : 'w-full ring-1 ring-black/10'
        )}
      />
      <span className='inline-flex items-center gap-1.5 text-sm font-medium'>
        {t('Join Telegram group')}
        <ExternalLink className='size-4' aria-hidden='true' />
      </span>
    </a>
  )
}
