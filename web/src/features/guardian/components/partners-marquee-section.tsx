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
import { ArrowUpRight, Copy } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { cn } from '@/lib/utils'

interface GuardianPartnerItem {
  id: string
  name: string
  description: string
  href: string
  displayUrl: string
  image: string
  darkImage?: string
  bannerTone: 'light' | 'dark' | 'adaptive'
  bannerClassName?: string
  promoCode?: string
  promoNote?: string
}

function PartnerBannerImage(props: {
  partner: GuardianPartnerItem
  isClone: boolean
}) {
  const partner = props.partner
  const imageClassName =
    'size-full object-contain transition-transform duration-300 group-hover/partner:scale-[1.02] motion-reduce:transform-none motion-reduce:transition-none'

  if (partner.darkImage) {
    return (
      <>
        <img
          src={partner.image}
          alt={props.isClone ? '' : partner.name}
          loading='lazy'
          decoding='async'
          draggable={false}
          className={cn(imageClassName, 'block dark:hidden')}
        />
        <img
          src={partner.darkImage}
          alt=''
          aria-hidden='true'
          loading='lazy'
          decoding='async'
          draggable={false}
          className={cn(imageClassName, 'hidden dark:block')}
        />
      </>
    )
  }

  return (
    <img
      src={partner.image}
      alt={props.isClone ? '' : partner.name}
      loading='lazy'
      decoding='async'
      draggable={false}
      className={imageClassName}
    />
  )
}

function getBannerFrameClass(tone: GuardianPartnerItem['bannerTone']): string {
  if (tone === 'dark') {
    return 'bg-[#12182b] px-2.5 py-2'
  }
  if (tone === 'adaptive') {
    return 'bg-white px-2.5 py-2 dark:bg-[#161616]'
  }
  return 'bg-[#f4f3ef] dark:brightness-[0.94]'
}

function PartnerCard(props: {
  partner: GuardianPartnerItem
  isClone?: boolean
}) {
  const { t } = useTranslation()
  const partner = props.partner
  const isClone = Boolean(props.isClone)

  return (
    <li className='w-[17rem] shrink-0 sm:w-[19.5rem]'>
      <article className='g-rule flex h-full flex-col overflow-hidden rounded-[8px] border bg-[var(--g-paper-raised)] shadow-[0_1px_0_var(--g-rule)] transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-[var(--g-rule-strong)] hover:shadow-[0_16px_32px_-24px_rgb(40_30_20/0.35)] motion-reduce:transform-none motion-reduce:transition-none'>
        <a
          href={partner.href}
          target='_blank'
          rel='noopener noreferrer'
          tabIndex={isClone ? -1 : undefined}
          className='group/partner flex flex-1 flex-col outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]/50 focus-visible:ring-inset'
        >
          <div
            className={cn(
              'g-rule relative h-[5.5rem] w-full overflow-hidden border-b sm:h-[6rem]',
              partner.bannerClassName ?? getBannerFrameClass(partner.bannerTone)
            )}
          >
            <PartnerBannerImage partner={partner} isClone={isClone} />
          </div>

          <div className='flex min-h-[6.5rem] flex-1 flex-col px-3.5 pt-3 pb-2.5'>
            <div className='flex items-start justify-between gap-2'>
              <h3 className='text-[0.875rem] leading-snug font-medium text-[var(--g-ink)] transition-colors group-hover/partner:text-[var(--g-accent)]'>
                {partner.name}
              </h3>
              <ArrowUpRight
                aria-hidden='true'
                className='mt-0.5 size-4 shrink-0 text-[var(--g-ink-soft)] transition-transform duration-200 group-hover/partner:translate-x-0.5 group-hover/partner:-translate-y-0.5 group-hover/partner:text-[var(--g-accent)] motion-reduce:transform-none'
              />
            </div>
            <p className='mt-1.5 text-[0.75rem] leading-relaxed text-[var(--g-ink-soft)]'>
              {partner.description}
            </p>
          </div>
        </a>

        <div className='g-rule flex min-h-10 items-center justify-between gap-2 border-t bg-[color-mix(in_srgb,var(--g-paper-sunk)_42%,var(--g-paper-raised))] px-3.5 py-1.5 text-xs'>
          {partner.promoCode ? (
            <>
              <span className='flex min-w-0 items-center gap-1.5 text-[var(--g-ink-soft)]'>
                <span className='shrink-0'>{t('Promo code')}</span>
                <code className='g-mono truncate rounded-[6px] bg-[var(--g-accent-wash)] px-1.5 py-0.5 text-[0.75rem] font-medium text-[var(--g-accent)]'>
                  {partner.promoCode}
                </code>
                {partner.promoNote && (
                  <span className='truncate text-[0.75rem] text-[var(--g-ink-soft)]'>
                    {partner.promoNote}
                  </span>
                )}
              </span>
              {isClone ? (
                <span
                  aria-hidden='true'
                  className='g-rule inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] border text-[var(--g-ink-soft)]'
                >
                  <Copy className='size-3.5' />
                </span>
              ) : (
                <CopyButton
                  value={partner.promoCode}
                  variant='ghost'
                  size='icon'
                  className='g-partner-copy size-7'
                  iconClassName='size-3.5'
                  tooltip={t('Copy promo code')}
                  aria-label={t('Copy promo code {{code}}', {
                    code: partner.promoCode,
                  })}
                />
              )}
            </>
          ) : (
            <>
              <span className='g-mono truncate text-[0.75rem] text-[var(--g-ink-soft)]'>
                {partner.displayUrl}
              </span>
              <span className='shrink-0 font-medium text-[var(--g-accent)]'>
                {t('Visit')}
              </span>
            </>
          )}
        </div>
      </article>
    </li>
  )
}

function PartnerMarqueeRow(props: {
  partners: GuardianPartnerItem[]
  ariaLabel: string
  reverse?: boolean
}) {
  return (
    <div className='g-partners-viewport'>
      <div
        className={cn(
          'g-partners-track',
          props.reverse && 'g-partners-track-reverse'
        )}
      >
        <ul className='g-partners-group' aria-label={props.ariaLabel}>
          {props.partners.map((partner) => (
            <PartnerCard key={partner.id} partner={partner} />
          ))}
        </ul>
        <ul
          className='g-partners-group'
          aria-hidden='true'
          data-marquee-clone='true'
        >
          {props.partners.map((partner) => (
            <PartnerCard
              key={`${partner.id}-clone-1`}
              partner={partner}
              isClone
            />
          ))}
        </ul>
        <ul
          className='g-partners-group'
          aria-hidden='true'
          data-marquee-clone='true'
        >
          {props.partners.map((partner) => (
            <PartnerCard
              key={`${partner.id}-clone-2`}
              partner={partner}
              isClone
            />
          ))}
        </ul>
      </div>
    </div>
  )
}

export function PartnersMarqueeSection() {
  const { i18n, t } = useTranslation()
  const isChinese = (i18n.resolvedLanguage || i18n.language || '')
    .toLowerCase()
    .startsWith('zh')
  const proxyLaneVariant = isChinese ? 'zh' : 'en'

  const partners: GuardianPartnerItem[] = [
    {
      id: 'adspower',
      name: t('AdsPower Antidetect Browser'),
      description: t(
        'Isolated browser profiles for every account ("one window, one account, one IP") to reduce ban risk. Sign up for a free 7-day trial (activate under "Free Trial" at bottom-left).'
      ),
      href: 'https://www.adspower.net/share/PcqC78',
      displayUrl: 'adspower.net/share/PcqC78',
      image: '/images/guardian/partners/adspower.jpg',
      bannerTone: 'dark',
      bannerClassName: 'bg-[#090d24] px-2.5 py-2',
      promoCode: 'PcqC78',
      promoNote: t('10% off 1st month · 50% off annual'),
    },
    {
      id: 'proxylane',
      name: t('ProxyLane · Dedicated Static Residential IP for Claude'),
      description: t(
        'Dedicated static residential IP for Claude with native ISP and strict IP & subnet screening.'
      ),
      href: 'https://proxylane.dev/?r=xrrkv5c14udx9pfz41f62icz',
      displayUrl: 'proxylane.dev',
      image: `/images/guardian/partners/proxylane-${proxyLaneVariant}-light.png`,
      darkImage: `/images/guardian/partners/proxylane-${proxyLaneVariant}-dark.png`,
      bannerTone: 'adaptive',
      promoCode: 'GUARDIAN30',
      promoNote: t('30% off static IPs'),
    },
    {
      id: 'dpcc-api',
      name: 'DPCC API',
      description: t(
        "Don't want to configure the environment yourself? Try DPCC API for full Claude access."
      ),
      href: 'https://api.dpccgaming.xyz',
      displayUrl: 'api.dpccgaming.xyz',
      image: '/images/guardian/partners/dpcc-api.webp',
      bannerTone: 'light',
      bannerClassName: 'bg-[#edf4fc] px-2.5 py-2 dark:brightness-[0.95]',
    },
    {
      id: 'guardian-setup',
      name: t('Claude-Guardian Setup · Skill Website'),
      description: t(
        'Prefer not to set it up yourself? Get hands-on setup help and visit the Skill website here.'
      ),
      href: 'https://api.dpccgaming.xyz/guardian',
      displayUrl: 'api.dpccgaming.xyz/guardian',
      image: '/images/guardian/partners/guardian-setup.webp',
      bannerTone: 'dark',
      bannerClassName: 'bg-[#231814] px-2.5 py-2',
    },
    {
      id: 'mac-mini',
      name: t('Overseas Mac mini Hosting'),
      description: t(
        'Connect remotely to an overseas Mac mini to use Claude without KYC or ban worries.'
      ),
      href: 'https://api.dpccgaming.xyz/guardian/services?category=mac_mini',
      displayUrl: 'api.dpccgaming.xyz/guardian/services',
      image: '/images/guardian/partners/mac-mini.png',
      bannerTone: 'light',
    },
    {
      id: 'qiansu',
      name: t('Qiansu Network · Dual-ISP Residential VPS'),
      description: t(
        'Direct dual-ISP residential VPS with clean residential IPs.'
      ),
      href: 'https://www.qsu.hk/aff/WQWMVWIF',
      displayUrl: 'qsu.hk',
      image: '/images/guardian/partners/qiansu.png',
      bannerTone: 'dark',
      promoCode: 'qsuyun888',
    },
  ]

  const splitIndex = Math.ceil(partners.length / 2)
  const topRowPartners = partners.slice(0, splitIndex)
  const bottomRowPartners = partners.slice(splitIndex)

  return (
    <section
      id='partners'
      aria-labelledby='partners-title'
      className='g-rule scroll-mt-20 border-t'
    >
      <div className='mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-14 2xl:max-w-7xl'>
        <div className='flex flex-wrap items-end justify-between gap-x-6 gap-y-2'>
          <div>
            <p className='g-eyebrow'>{t('Partners')}</p>
            <h2
              id='partners-title'
              className='g-heading mt-2 text-2xl sm:text-[1.75rem]'
            >
              {t('Official partners & services')}
            </h2>
          </div>
          <p className='g-mono text-xs text-[var(--g-ink-soft)]'>
            {t('Hover to pause · Click to open')}
          </p>
        </div>

        <div
          className='mt-7 flex flex-col gap-5'
          data-testid='guardian-partners-marquee'
        >
          <PartnerMarqueeRow
            partners={topRowPartners}
            ariaLabel={t('Partners')}
          />
          <PartnerMarqueeRow
            partners={bottomRowPartners}
            ariaLabel={t('Partners')}
            reverse
          />
        </div>
      </div>
    </section>
  )
}
