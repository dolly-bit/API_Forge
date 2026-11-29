package com.apiforge.plan;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/plans")
public class PlanController {

    private final PlanRepository plans;

    public PlanController(PlanRepository plans) {
        this.plans = plans;
    }

    @GetMapping
    public List<PlanResponse> list() {
        return plans.findAllByActiveTrueOrderByMonthlyRequestLimitAsc()
                .stream().map(PlanResponse::from).toList();
    }

    public record PlanResponse(UUID id, String code, String name, long monthlyRequestLimit) {
        static PlanResponse from(Plan plan) {
            return new PlanResponse(plan.getId(), plan.getCode(), plan.getName(),
                    plan.getMonthlyRequestLimit());
        }
    }
}
