package com.sarvbiolabs.atlas.security;

import com.sarvbiolabs.atlas.model.UserRecord;
import com.sarvbiolabs.atlas.repository.UserRepository;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
public class AtlasUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;

    public AtlasUserDetailsService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String identifier) throws UsernameNotFoundException {
        UserRecord record = userRepository.findByEmailOrUsername(identifier)
                .orElseThrow(() -> new UsernameNotFoundException("Invalid credentials"));
        return AtlasUserPrincipal.from(record);
    }
}
