import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  staffEvalActionSchema,
  staffEvalApproveSchema,
  staffEvalAssignSchema,
  staffEvalMonthQuerySchema,
  staffEvalProposalDecisionSchema,
  staffEvalProposalSchema,
  staffEvalReasonActionSchema,
  staffEvalReviewSaveSchema,
  staffEvalRowsQuerySchema,
  staffEvalSelfSaveSchema
} from '@sotd/shared'
import { capabilitiesOf } from '../auth/auth-user'
import { requireAnyCap, requireCap } from '../../plugins/auth'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { Notifier } from '../push/notifier'
import { createAssignmentsService } from './assignments'
import { createEvaluationsService } from './evaluations.service'
import { createRowsService } from './rows'

const idParams = z.object({ id: z.uuid() })
const taskParams = z.object({ id: z.uuid(), taskId: z.uuid() })
const assignmentsQuery = staffEvalRowsQuerySchema

export function evaluationRoutes(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}): FastifyPluginAsync {
  const evals = createEvaluationsService(deps)
  const assignments = createAssignmentsService(deps)
  const rows = createRowsService(deps)

  const cfg = (r: FastifyRequest): boolean => capabilitiesOf(r.user!).manageStaffEvalConfig

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const review = [requireCap('reviewStaff')]

    app.get(
      '/staff-eval/mine',
      {
        schema: { querystring: staffEvalMonthQuerySchema },
        preHandler: [requireCap('selfEvaluate')]
      },
      async (r) => evals.mine(r.user!, cfg(r), r.query.month)
    )

    app.get(
      '/staff-eval/rows',
      {
        schema: { querystring: staffEvalRowsQuerySchema },
        preHandler: [requireAnyCap('reviewStaff', 'manageStaffEvalConfig')]
      },
      async (r) => rows.rows(r.user!, cfg(r), r.query)
    )

    app.get(
      '/staff-eval/assignments',
      { schema: { querystring: assignmentsQuery }, preHandler: review },
      async (r) => assignments.get(r.user!, cfg(r), r.query)
    )
    app.put(
      '/staff-eval/assignments',
      { schema: { body: staffEvalAssignSchema }, preHandler: review },
      async (r) => assignments.put(r.user!, cfg(r), r.body)
    )

    app.get(
      '/staff-eval/evaluations/:id',
      {
        schema: { params: idParams },
        preHandler: [requireAnyCap('selfEvaluate', 'reviewStaff', 'manageStaffEvalConfig')]
      },
      async (r) => evals.get(r.user!, cfg(r), r.params.id)
    )

    app.post(
      '/staff-eval/evaluations/:id/proposals',
      {
        schema: { params: idParams, body: staffEvalProposalSchema },
        preHandler: [requireCap('selfEvaluate')]
      },
      async (r) => evals.proposeTask(r.user!, cfg(r), r.params.id, r.body)
    )
    app.patch(
      '/staff-eval/evaluations/:id/proposals/:taskId',
      {
        schema: { params: taskParams, body: staffEvalProposalDecisionSchema },
        preHandler: review
      },
      async (r) => evals.decideProposal(r.user!, cfg(r), r.params.id, r.params.taskId, r.body)
    )

    app.put(
      '/staff-eval/evaluations/:id/self',
      {
        schema: { params: idParams, body: staffEvalSelfSaveSchema },
        preHandler: [requireCap('selfEvaluate')]
      },
      async (r) => evals.saveSelf(r.user!, cfg(r), r.params.id, r.body)
    )
    app.post(
      '/staff-eval/evaluations/:id/submit',
      {
        schema: { params: idParams, body: staffEvalActionSchema },
        preHandler: [requireCap('selfEvaluate')]
      },
      async (r) => evals.submit(r.user!, cfg(r), r.params.id, r.body.baseRevision)
    )
    app.post(
      '/staff-eval/evaluations/:id/withdraw',
      {
        schema: { params: idParams, body: staffEvalActionSchema },
        preHandler: [requireCap('selfEvaluate')]
      },
      async (r) => evals.withdraw(r.user!, cfg(r), r.params.id, r.body.baseRevision)
    )

    app.put(
      '/staff-eval/evaluations/:id/review',
      {
        schema: { params: idParams, body: staffEvalReviewSaveSchema },
        preHandler: review
      },
      async (r) => evals.saveReview(r.user!, cfg(r), r.params.id, 'TEAM', r.body)
    )
    app.post(
      '/staff-eval/evaluations/:id/review/complete',
      { schema: { params: idParams, body: staffEvalActionSchema }, preHandler: review },
      async (r) => evals.completeReview(r.user!, cfg(r), r.params.id, r.body.baseRevision)
    )
    app.post(
      '/staff-eval/evaluations/:id/return',
      { schema: { params: idParams, body: staffEvalReasonActionSchema }, preHandler: review },
      async (r) => evals.sendBack(r.user!, cfg(r), r.params.id, r.body.baseRevision, r.body.reason)
    )

    const approveCap = [requireCap('approveStaffEval')]
    app.put(
      '/staff-eval/evaluations/:id/final',
      {
        schema: { params: idParams, body: staffEvalReviewSaveSchema },
        preHandler: approveCap
      },
      async (r) => evals.saveReview(r.user!, cfg(r), r.params.id, 'FINAL', r.body)
    )
    app.post(
      '/staff-eval/approve',
      { schema: { body: staffEvalApproveSchema }, preHandler: approveCap },
      async (r, reply) => {
        await evals.approve(r.user!, cfg(r), r.body)
        return reply.code(204).send()
      }
    )
    app.post(
      '/staff-eval/evaluations/:id/reopen',
      { schema: { params: idParams, body: staffEvalReasonActionSchema }, preHandler: approveCap },
      async (r) => evals.reopen(r.user!, cfg(r), r.params.id, r.body.baseRevision, r.body.reason)
    )
  }
}
