// Package job tracks long work (setup, install) as steps the web app and the local page poll.
package job

import (
	"crypto/rand"
	"encoding/hex"
	"sync"
	"time"
)

type State string

const (
	Pending   State = "pending"
	Running   State = "running"
	Done      State = "done"
	Skipped   State = "skipped"
	Failed    State = "failed"
	NeedsUser State = "needs_user" // waiting on something only the person can do
)

type Step struct {
	ID       string  `json:"id"`
	Title    string  `json:"title"`
	State    State   `json:"state"`
	Detail   string  `json:"detail,omitempty"`
	Progress float64 `json:"progress,omitempty"` // 0..1 while running, when known
}

// Problem is a failure the person can fix: what happened and the one thing to do about it.
type Problem struct {
	Code   string            `json:"code"`
	Title  string            `json:"title"`
	Fix    string            `json:"fix"`
	Action string            `json:"action,omitempty"` // a button the UI offers: retry, open_setup, install_for, open_sdk_manager, accept_license
	Data   map[string]string `json:"data,omitempty"`
	Log    string            `json:"log,omitempty"` // compiler output, last lines
}

func (p *Problem) Error() string { return p.Title }

type Snapshot struct {
	ID       string            `json:"id"`
	Kind     string            `json:"kind"`
	State    State             `json:"state"`
	Steps    []Step            `json:"steps"`
	Problem  *Problem          `json:"problem,omitempty"`
	Result   map[string]string `json:"result,omitempty"`
	Started  time.Time         `json:"started"`
	Finished *time.Time        `json:"finished,omitempty"`
}

type Job struct {
	mu   sync.Mutex
	snap Snapshot
}

func newID() string {
	b := make([]byte, 9)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func New(kind string, steps ...Step) *Job {
	for i := range steps {
		if steps[i].State == "" {
			steps[i].State = Pending
		}
	}
	return &Job{snap: Snapshot{ID: newID(), Kind: kind, State: Running, Steps: steps, Started: time.Now()}}
}

func (j *Job) ID() string { return j.snap.ID }

func (j *Job) Snapshot() Snapshot {
	j.mu.Lock()
	defer j.mu.Unlock()
	s := j.snap
	s.Steps = append([]Step(nil), j.snap.Steps...)
	return s
}

func (j *Job) Update(id string, state State, detail string, progress float64) {
	j.mu.Lock()
	defer j.mu.Unlock()
	for i := range j.snap.Steps {
		if j.snap.Steps[i].ID == id {
			j.snap.Steps[i].State = state
			j.snap.Steps[i].Detail = detail
			j.snap.Steps[i].Progress = progress
		}
	}
}

// Progress sets a running step's fraction without changing its words.
func (j *Job) Progress(id string, progress float64) {
	j.mu.Lock()
	defer j.mu.Unlock()
	for i := range j.snap.Steps {
		if j.snap.Steps[i].ID == id {
			j.snap.Steps[i].Progress = progress
		}
	}
}

func (j *Job) Finish(state State, p *Problem, result map[string]string) {
	j.mu.Lock()
	defer j.mu.Unlock()
	now := time.Now()
	j.snap.State = state
	j.snap.Problem = p
	j.snap.Result = result
	j.snap.Finished = &now
	if p != nil {
		for i := range j.snap.Steps {
			if j.snap.Steps[i].State == Running {
				j.snap.Steps[i].State = Failed
			}
		}
	}
}

func (j *Job) Done() bool {
	j.mu.Lock()
	defer j.mu.Unlock()
	return j.snap.Finished != nil
}

// Store keeps recent jobs by id.
type Store struct {
	mu   sync.Mutex
	jobs map[string]*Job
}

func NewStore() *Store { return &Store{jobs: map[string]*Job{}} }

func (s *Store) Add(j *Job) {
	s.mu.Lock()
	defer s.mu.Unlock()
	// Forget finished jobs after an hour.
	for id, old := range s.jobs {
		if f := old.Snapshot().Finished; f != nil && time.Since(*f) > time.Hour {
			delete(s.jobs, id)
		}
	}
	s.jobs[j.ID()] = j
}

func (s *Store) Get(id string) *Job {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.jobs[id]
}

// Running returns a job of this kind that hasn't finished, if any.
func (s *Store) Running(kind string) *Job {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, j := range s.jobs {
		if j.snap.Kind == kind && !j.Done() {
			return j
		}
	}
	return nil
}
