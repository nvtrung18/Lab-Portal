package com.web.labportalbackend.auth.config;

import com.web.labportalbackend.auth.security.CustomUserDetailsService;
import com.web.labportalbackend.auth.security.JwtAuthenticationFilter;
import com.web.labportalbackend.auth.security.PortalAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Spring Security configuration with JWT authentication.
 * <p>
 * Flow: Request → JwtAuthenticationFilter → SecurityContext → Controller
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final CustomUserDetailsService userDetailsService;
    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final PortalAccessService portalAccessService;

    @Value("${app.cors.allowed-origins:http://localhost:5173}")
    private String configuredAllowedOrigins;

    /**
     * Paths accessible without authentication.
     */
    private static final String[] PUBLIC_URLS = {
            "/auth/login",
            "/auth/google",
            "/auth/register",
            "/auth/register/send-code",
            "/auth/register/verify-code",
            "/auth/forgot-password/send-code",
            "/auth/forgot-password/verify-code",
            "/auth/reset-password",
            "/auth/refresh-token",
            "/auth/health",
            "/actuator/health",
            "/actuator/health/**",
            "/system/**",
            "/v3/api-docs/**",
            "/swagger-ui/**",
            "/swagger-ui.html",
            "/swagger-resources/**",
            "/uploads/**"
    };

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    public DaoAuthenticationProvider authenticationProvider() {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider();
        provider.setUserDetailsService(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder());
        return provider;
    }

    @Bean
    public AuthenticationManager authenticationManager(
            AuthenticationConfiguration authConfig) throws Exception {
        return authConfig.getAuthenticationManager();
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session ->
                        session.sessionCreationPolicy(SessionCreationPolicy.STATELESS)
                )
                .authenticationProvider(authenticationProvider())
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.GET, "/public/website").permitAll()
                        .requestMatchers(PUBLIC_URLS).permitAll()
                        // Admission remains available before the student is accepted.
                        // Guests (users who belong to no approved project yet) reach only this allow-list.
                        .requestMatchers(HttpMethod.GET, "/users/me", "/auth/me",
                                "/labs", "/labs/{labId}", "/applications/users/{userId}",
                                "/research-projects/catalog").authenticated()
                        .requestMatchers(HttpMethod.POST, "/applications/projects/{projectId}/apply").authenticated()
                        .requestMatchers(HttpMethod.PUT, "/users/me").authenticated()
                        .requestMatchers("/notifications/**").authenticated()
                        // Public policy is available before admission; capability/resource checks remain mandatory.
                        .requestMatchers(HttpMethod.POST, "/ai/assistants/LAB_ASSISTANT/chat").authenticated()
                        // Root only assigns hierarchy roles; PortalAccessService never admits it elsewhere.
                        .requestMatchers("/root/**").hasRole("ROOT")
                        .anyRequest().access((authentication, context) ->
                                new AuthorizationDecision(portalAccessService.canEnter(authentication.get())))
                )
                .addFilterBefore(jwtAuthenticationFilter,
                        UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(parseAllowedOrigins(configuredAllowedOrigins));
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept", "X-Request-Id"));
        config.setAllowCredentials(false);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    private List<String> parseAllowedOrigins(String origins) {
        if (origins == null || origins.isBlank()) {
            throw new IllegalStateException("APP_CORS_ALLOWED_ORIGINS must contain at least one exact origin.");
        }

        Set<String> parsed = Arrays.stream(origins.split(","))
                .map(String::trim)
                .filter(value -> !value.isBlank())
                .collect(Collectors.toCollection(LinkedHashSet::new));
        if (parsed.isEmpty() || parsed.stream().anyMatch(origin -> !isExactHttpOrigin(origin))) {
            throw new IllegalStateException("APP_CORS_ALLOWED_ORIGINS must contain valid exact HTTP(S) origins.");
        }
        return List.copyOf(parsed);
    }

    private boolean isExactHttpOrigin(String origin) {
        try {
            URI uri = new URI(origin);
            String scheme = uri.getScheme();
            int port = uri.getPort();
            return ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                    && uri.getHost() != null
                    && uri.getUserInfo() == null
                    && (uri.getRawPath() == null || uri.getRawPath().isEmpty())
                    && uri.getRawQuery() == null
                    && uri.getRawFragment() == null
                    && (port == -1 || (port > 0 && port <= 65535));
        } catch (URISyntaxException ex) {
            return false;
        }
    }
}
