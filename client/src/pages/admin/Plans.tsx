import {
  BULK_MAX,
  CURRENCIES,
  CYCLES_MAX,
  INTERVALS,
  PERKS,
  PLAN_ABOUT_MAX,
  PLAN_CHARACTERS_MAX,
  PLAN_NAME_MAX,
  billingOf,
  moneyText,
  unitsIn,
  type Bulk,
  type Currency,
  type Interval,
  type PlanDraft,
  type PlanRow,
} from '@singularity/shared'
import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/bits.tsx'
import type { AdminPages } from '../../lib/world.ts'
import { Field, Loading, Split, Sure, Toggle, useSaved, type SectionProps } from './parts.tsx'
import { howMany } from './Roles.tsx'
import { everyText } from '../../lib/billing.ts'

const NEW = 'new'

const BLANK: PlanDraft = {
  name: '',
  about: '',
  price: 0,
  currency: 'USD',
  interval: 'month',
  every: 1,
  bulk: [],
  perks: { characters: 1, fullMind: true },
  isDefault: false,
  active: true,
  hidden: false,
  highlighted: false,
  sort: 0,
}

/** A whole number someone is typing. */
const Whole = ({
  value,
  onChange,
  ...rest
}: { value: number; onChange: (n: number) => void } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange'
>) => {
  const [typed, setTyped] = useState(String(value))

  return (
    <input
      {...rest}
      type="number"
      step={1}
      required
      value={typed}
      onChange={(e) => (setTyped(e.target.value), onChange(Number(e.target.value)))}
    />
  )
}

export function PlansSection({ ask, rest: [chosen], open, live, pages }: SectionProps & { pages: AdminPages }) {
  const plans = pages.plans?.plans

  useEffect(() => {
    if (live) ask({ do: 'plans' })
  }, [ask, live])
  useSaved(pages.plans, open)

  if (!plans) return <Loading />

  const plan = chosen === NEW ? null : (plans.find((p) => p.id === chosen) ?? plans[0]!)
  const last = Math.max(0, ...plans.map((p) => p.sort))

  return (
    <Split
      chosen={!!chosen}
      back="All plans"
      onBack={() => open()}
      list={
        <>
          <ul className="panel rows">
            {plans.map((p) => (
              <li key={p.id}>
                <button type="button" aria-current={p === plan} onClick={() => open(p.id)}>
                  <span>
                    <strong>{p.name}</strong>
                    <span className="dim">
                      {moneyText(p.price, p.currency)}
                      {p.price > 0 && ` ${everyText(p)}`}
                      {!p.isDefault && `, ${howMany(p.handlers)}`}
                    </span>
                  </span>
                  <span className="chips">
                    {p.isDefault && <em className="chip accent">Default</em>}
                    {!p.active ? <em className="chip">Off</em> : p.hidden && <em className="chip">Hidden</em>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Button main icon="plus" className="wide" onClick={() => open(NEW)}>
            New plan
          </Button>
        </>
      }
    >
      <PlanForm
        key={plan ? JSON.stringify({ ...plan, handlers: 0 }) : NEW}
        plan={plan}
        start={plan ?? { ...BLANK, sort: last + 1 }}
        onSave={(draft) => ask({ do: 'savePlan', id: plan?.id ?? null, draft })}
        onRemove={(id) => (ask({ do: 'removePlan', id }), open())}
      />
    </Split>
  )
}

function PlanForm({
  plan,
  start,
  onSave,
  onRemove,
}: {
  plan: PlanRow | null
  start: PlanDraft
  onSave: (draft: PlanDraft) => void
  onRemove: (id: string) => void
}) {
  const [draft, setDraft] = useState(start)
  const [price, setPrice] = useState(String(start.price / unitsIn(start.currency)))
  const set = (some: Partial<PlanDraft>) => setDraft((d) => ({ ...d, ...some }))
  const { bulk, perks, currency, interval, every } = draft
  const whole: PlanDraft = { ...draft, price: Math.round(Number(price) * unitsIn(currency)) || 0 }
  const unlimited = perks.characters === 0
  const changeBulk = (i: number, some: Partial<Bulk>) =>
    set({ bulk: bulk.map((b, at) => (at === i ? { ...b, ...some } : b)) })

  return (
    <form className="panel" onSubmit={(e) => (e.preventDefault(), onSave(whole))}>
      <h2>{plan?.name ?? 'New plan'}</h2>
      <Field label="Name">
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={PLAN_NAME_MAX}
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        )}
      </Field>
      <Field label="Short description">
        {(ids) => (
          <input
            {...ids}
            maxLength={PLAN_ABOUT_MAX}
            value={draft.about}
            onChange={(e) => set({ about: e.target.value })}
          />
        )}
      </Field>

      <h3>Price</h3>
      <div className="two">
        <Field label="Amount">
          {(ids) => (
            <input
              {...ids}
              type="number"
              min={0}
              step={1 / unitsIn(currency)}
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          )}
        </Field>
        <Field label="Currency">
          {(ids) => (
            <select {...ids} value={currency} onChange={(e) => set({ currency: e.target.value as Currency })}>
              {Object.keys(CURRENCIES).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Paid every">
          {(ids) => <Whole {...ids} min={1} max={365} value={every} onChange={(n) => set({ every: n })} />}
        </Field>
        <Field label="Period">
          {(ids) => (
            <select {...ids} value={interval} onChange={(e) => set({ interval: e.target.value as Interval })}>
              {INTERVALS.map((i) => (
                <option key={i} value={i}>
                  {every === 1 ? i : `${i}s`}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <h3>Longer periods</h3>
      {bulk.map((b, i) => (
        <BulkRow
          key={i}
          bulk={b}
          plan={whole}
          onChange={(some) => changeBulk(i, some)}
          onRemove={() => set({ bulk: bulk.filter((_, at) => at !== i) })}
        />
      ))}
      {bulk.length < BULK_MAX && (
        <Button
          icon="plus"
          onClick={() =>
            set({ bulk: [...bulk, { cycles: bulk.some((b) => b.cycles === 12) ? 6 : 12, discount: 20, name: '' }] })
          }
        >
          Add a longer period
        </Button>
      )}

      <h3>What’s included</h3>
      <div className="toggles-list">
        <Toggle
          name="No limit on characters"
          about="They can watch over as many as the world has room for."
          on={unlimited}
          onChange={(on) => set({ perks: { ...perks, characters: on ? 0 : 1 } })}
        />
        {!unlimited && (
          <Field label={PERKS.characters.name}>
            {(ids) => (
              <Whole
                {...ids}
                min={1}
                max={PLAN_CHARACTERS_MAX}
                value={perks.characters}
                onChange={(n) => set({ perks: { ...perks, characters: n || 1 } })}
              />
            )}
          </Field>
        )}
        <Toggle
          name={PERKS.fullMind.name}
          about={PERKS.fullMind.about}
          on={perks.fullMind}
          onChange={(fullMind) => set({ perks: { ...perks, fullMind } })}
        />
      </div>

      <h3>Who sees it</h3>
      <div className="toggles-list">
        <Toggle
          name="On offer"
          about="Turn this off to stop selling it. Anyone who has it keeps it."
          on={draft.active}
          onChange={(active) => set({ active })}
        />
        <Toggle
          name="Hidden"
          about="Handlers can’t see it or buy it, but you can give it to them."
          on={draft.hidden}
          onChange={(hidden) => set({ hidden })}
        />
        <Toggle
          name="Our pick"
          about="Makes it stand out from the others."
          on={draft.highlighted}
          onChange={(highlighted) => set({ highlighted })}
        />
        <Toggle
          name="Default"
          about="What handlers have when they aren’t paying. It has to be free."
          on={draft.isDefault}
          disabled={!!plan?.isDefault}
          onChange={(isDefault) => set({ isDefault })}
        />
      </div>
      <Field label="Place in the list" hint="Lower numbers come first.">
        {(ids) => <Whole {...ids} min={0} max={1000} value={draft.sort} onChange={(sort) => set({ sort })} />}
      </Field>

      {!!plan?.handlers && (
        <p className="dim">
          {howMany(plan.handlers)} on this plan now. A new price only applies to people who buy or switch to it from now
          on, but changes to what’s included apply to everyone straight away.
        </p>
      )}
      <div className="choices">
        <Button main type="submit" disabled={!draft.name.trim()}>
          {plan ? 'Save changes' : 'Create plan'}
        </Button>
        {plan && !plan.isDefault && (
          <Sure
            question={`Delete ${plan.name}? If anyone has ever had it, it’s turned off instead.`}
            yes="Delete it"
            onYes={() => onRemove(plan.id)}
          >
            Delete
          </Sure>
        )}
      </div>
    </form>
  )
}

/** One longer period, with what people would pay for it. */
function BulkRow({
  bulk,
  plan,
  onChange,
  onRemove,
}: {
  bulk: Bulk
  plan: PlanDraft
  onChange: (some: Partial<Bulk>) => void
  onRemove: () => void
}) {
  const way = bulk.cycles > 1 ? billingOf({ ...plan, bulk: [bulk] }).at(-1)! : null
  const unit = plan.every === 1 ? `${plan.interval}s` : `lots of ${plan.every} ${plan.interval}s`

  return (
    <div className="bulk">
      <div className="three">
        <Field label={`How many ${unit}`}>
          {(ids) => (
            <Whole {...ids} min={2} max={CYCLES_MAX} value={bulk.cycles} onChange={(cycles) => onChange({ cycles })} />
          )}
        </Field>
        <Field label="Percent off">
          {(ids) => (
            <Whole {...ids} min={0} max={90} value={bulk.discount} onChange={(discount) => onChange({ discount })} />
          )}
        </Field>
        <Field label="Name">
          {(ids) => (
            <input
              {...ids}
              maxLength={PLAN_NAME_MAX}
              placeholder={way && !bulk.name ? way.label : ''}
              value={bulk.name}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          )}
        </Field>
      </div>
      <div className="row">
        <p>
          {way && plan.price > 0 && (
            <>
              <strong>{moneyText(way.price, plan.currency)}</strong> {everyText(plan, bulk.cycles)}
              {way.saved > 0 && `, which saves ${moneyText(way.saved, plan.currency)}`}
            </>
          )}
        </p>
        <Button onClick={onRemove}>Remove</Button>
      </div>
    </div>
  )
}
