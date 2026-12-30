package com.materialscart.professionals;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.security.Caller;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/professionals")
@Tag(name = "Find Professionals")
public class ProfessionalsController {
    private final ProfessionalsView view;
    private final ProfessionalsService service;

    public ProfessionalsController(ProfessionalsView view, ProfessionalsService service) { this.view = view; this.service = service; }

    @GetMapping
    @Operation(summary = "Contractors, projects, reviews and enquiries scoped to the caller; guests receive published records only")
    public Map<String, List<ObjectNode>> load() { return view.load(Caller.current()); }

    @PostMapping("/actions")
    @Operation(summary = "Runs one command, for example enquiry.create or verification.advance")
    public Map<String, Object> run(@RequestBody JsonNode body) { return service.run(body, Caller.current()); }
}
