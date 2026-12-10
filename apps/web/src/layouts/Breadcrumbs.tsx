import { Breadcrumb } from 'antd'
import { Link } from 'react-router'
import type { Crumb } from './nav-items'

export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <Breadcrumb
      style={{ marginBottom: 12 }}
      items={crumbs.map((c, i) => ({
        title: c.path && i < crumbs.length - 1 ? <Link to={c.path}>{c.label}</Link> : c.label
      }))}
    />
  )
}
