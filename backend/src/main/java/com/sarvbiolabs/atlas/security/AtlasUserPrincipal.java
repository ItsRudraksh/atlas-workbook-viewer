package com.sarvbiolabs.atlas.security;

import com.sarvbiolabs.atlas.model.Permission;
import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.model.UserRole;
import org.springframework.security.core.CredentialsContainer;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.io.Serial;
import java.io.Serializable;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;

public class AtlasUserPrincipal implements UserDetails, CredentialsContainer, Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private final String id;
    private final String email;
    private final String username;
    private final String displayName;
    private String passwordHash;
    private final UserRole role;
    private final int hierarchyRank;
    private final boolean active;
    private final boolean mustChangePassword;
    private final LinkedHashSet<Permission> permissions;

    public AtlasUserPrincipal(
            String id,
            String email,
            String username,
            String displayName,
            String passwordHash,
            UserRole role,
            int hierarchyRank,
            boolean active,
            boolean mustChangePassword,
            Set<Permission> permissions
    ) {
        this.id = id;
        this.email = email;
        this.username = username;
        this.displayName = displayName;
        this.passwordHash = passwordHash;
        this.role = role;
        this.hierarchyRank = hierarchyRank;
        this.active = active;
        this.mustChangePassword = mustChangePassword;
        this.permissions = permissions != null ? new LinkedHashSet<>(permissions) : new LinkedHashSet<>();
    }

    public static AtlasUserPrincipal from(UserRecord record) {
        return new AtlasUserPrincipal(
                record.id(),
                record.email(),
                record.username(),
                record.displayName(),
                record.passwordHash(),
                record.role(),
                record.hierarchyRank(),
                record.active(),
                record.mustChangePassword(),
                record.permissions()
        );
    }

    public String getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    @Override
    public String getUsername() {
        return username;
    }

    public String getDisplayName() {
        return displayName;
    }

    public UserRole getRole() {
        return role;
    }

    public int getHierarchyRank() {
        return hierarchyRank;
    }

    public boolean isActive() {
        return active;
    }

    public boolean isMustChangePassword() {
        return mustChangePassword;
    }

    public Set<Permission> getPermissions() {
        return Collections.unmodifiableSet(permissions);
    }

    public boolean hasPermission(Permission permission) {
        return permission != null && permissions.contains(permission);
    }

    public boolean isSuperAdmin() {
        return role == UserRole.SUPER_ADMIN;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        Set<GrantedAuthority> authorities = new LinkedHashSet<>();
        authorities.add(new SimpleGrantedAuthority("ROLE_" + role.name()));
        for (Permission permission : permissions) {
            authorities.add(new SimpleGrantedAuthority("PERM_" + permission.name()));
        }
        return Collections.unmodifiableSet(authorities);
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public void eraseCredentials() {
        this.passwordHash = null;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return active;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return active;
    }
}
