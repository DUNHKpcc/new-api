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

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { AnnouncementsSection } from './announcements-section'

type GlobalNotificationsSectionProps = {
  enabled: boolean
  data: string
  guardianEnabled: boolean
  guardianData: string
}

export function GlobalNotificationsSection(
  props: GlobalNotificationsSectionProps
) {
  const { t } = useTranslation()
  return (
    <Tabs defaultValue='main' className='min-w-0 gap-4'>
      <TabsList aria-label={t('Notification site')} className='w-full sm:w-fit'>
        <TabsTrigger className='px-4' value='main'>
          {t('Main site')}
        </TabsTrigger>
        <TabsTrigger className='px-4' value='guardian'>
          Guardian
        </TabsTrigger>
      </TabsList>
      <TabsContent value='main' keepMounted>
        <AnnouncementsSection
          enabled={props.enabled}
          data={props.data}
          site='main'
        />
      </TabsContent>
      <TabsContent value='guardian' keepMounted>
        <AnnouncementsSection
          enabled={props.guardianEnabled}
          data={props.guardianData}
          site='guardian'
        />
      </TabsContent>
    </Tabs>
  )
}
