package com.materialscart.auth;

import com.materialscart.security.Caller;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@Tag(name = "Auth")
public class AuthController {
    public record LoginRequest(@NotBlank @Size(max = 254) String email, @NotBlank @Size(max = 200) String password) {}
    public record RegisterRequest(@NotBlank @Size(max = 120) String name, @NotBlank @Email @Size(max = 254) String email,
                                  @NotBlank @Size(max = 20) String phone, @NotBlank @Size(min = 8, max = 72) String password,
                                  @NotBlank String role, @Size(max = 160) String company, @Size(max = 20) String gstin) {}
    public record OtpRequest(@NotBlank @Size(max = 20) String phone) {}
    public record OtpVerify(@NotBlank @Size(max = 20) String phone, @NotBlank @Pattern(regexp = "\\d{6}") String code) {}

    private final AuthService auth;

    public AuthController(AuthService auth) { this.auth = auth; }

    @PostMapping("/login")
    public Map<String, Object> login(@Valid @RequestBody LoginRequest r) { return auth.login(r.email(), r.password()); }

    @PostMapping("/register")
    public Map<String, Object> register(@Valid @RequestBody RegisterRequest r) { return auth.register(r); }

    @PostMapping("/otp/request")
    public Map<String, Object> otp(@Valid @RequestBody OtpRequest r) { return auth.requestOtp(r.phone()); }

    @PostMapping("/otp/verify")
    public Map<String, Object> verify(@Valid @RequestBody OtpVerify r) { return auth.verifyOtp(r.phone(), r.code()); }

    @GetMapping("/me")
    public Map<String, Object> me() { return auth.me(Caller.require()); }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout() { auth.logout(Caller.current()); }
}
