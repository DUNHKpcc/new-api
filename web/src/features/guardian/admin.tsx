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
import { Link } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { GuardianAccountScreenshotsPanel } from './components/admin/account-screenshots-panel'
import { GuardianAccountStatusPanel } from './components/admin/account-status-panel'
import { GuardianAfterSalesTermsPanel } from './components/admin/after-sales-terms-panel'
import { GuardianCustomerServicesPanel } from './components/admin/customer-services-panel'
import { GuardianOrdersPanel } from './components/admin/orders-panel'
import { GuardianQueuePanel } from './components/admin/queue-panel'
import { GuardianResellerAdminPanel } from './components/admin/reseller-panel'
import { GuardianServicesPanel } from './components/admin/services-panel'

export function GuardianAdmin() {
  const { t } = useTranslation()

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {t('Guardian services')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          variant='outline'
          className='gap-1.5'
          render={<Link to='/guardian' target='_blank' />}
        >
          {t('View page')}
          <ArrowUpRight aria-hidden='true' />
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <Tabs defaultValue='orders'>
          <TabsList>
            <TabsTrigger value='orders'>{t('Order')}</TabsTrigger>
            <TabsTrigger value='customer-services'>
              {t('Customer services')}
            </TabsTrigger>
            <TabsTrigger value='resellers'>{t('Resellers')}</TabsTrigger>
            <TabsTrigger value='queue'>{t('Queue')}</TabsTrigger>
            <TabsTrigger value='after-sales-terms'>
              {t('After-sales terms')}
            </TabsTrigger>
            <TabsTrigger value='services'>{t('Service catalog')}</TabsTrigger>
            <TabsTrigger value='account-status'>
              {t('Account status')}
            </TabsTrigger>
          </TabsList>
          <TabsContent value='resellers' className='mt-4'>
            <GuardianResellerAdminPanel />
          </TabsContent>
          <TabsContent value='orders' className='mt-4'>
            <GuardianOrdersPanel />
          </TabsContent>
          <TabsContent value='customer-services' className='mt-4'>
            <GuardianCustomerServicesPanel />
          </TabsContent>
          <TabsContent value='queue' className='mt-4'>
            <GuardianQueuePanel />
          </TabsContent>
          <TabsContent value='account-status' className='mt-4 space-y-4'>
            <GuardianAccountScreenshotsPanel />
            <GuardianAccountStatusPanel />
          </TabsContent>
          <TabsContent value='after-sales-terms' className='mt-4'>
            <GuardianAfterSalesTermsPanel />
          </TabsContent>
          <TabsContent value='services' className='mt-4'>
            <GuardianServicesPanel />
          </TabsContent>
        </Tabs>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
