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
import { useTranslation } from 'react-i18next'

// The complete email document needs its own viewport and must never run scripts,
// submit forms, or share an origin with the administration console.
export function EmailPreview(props: { html: string; subject: string }) {
  const { t } = useTranslation()
  return (
    <div className='min-w-0 space-y-2'>
      <h3 className='font-medium wrap-anywhere'>{props.subject}</h3>
      <iframe
        title={t('Email preview')}
        className='block h-[min(50dvh,32rem)] w-full rounded-md border bg-white'
        referrerPolicy='no-referrer'
        sandbox=''
        srcDoc={props.html}
      />
    </div>
  )
}
