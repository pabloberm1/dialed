package main

import (
	"github.com/pabloberm1/dialed/helper/internal/watch"
	"github.com/pabloberm1/dialed/helper/internal/winmtp"
)

func platformBackend() watch.Backend { return winmtp.New() }
